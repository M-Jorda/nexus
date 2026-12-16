#!/usr/bin/env bash
set -euo pipefail

# Restore drill: proves a backup archive actually restores, without touching
# the live database. Spins up a throwaway postgres:16-alpine container (no
# published port), restores the archive's dump into it, and prints per-table
# row counts next to the live database's. Run it monthly — a backup that has
# never been restored isn't a backup.
#
# Usage: ./scripts/restore-test.sh [archive.tar.gz]   (default: newest daily)
#
# Counts drifting slightly from live is expected (entries created since the
# backup ran); an empty restore or a pg_restore error is not.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INFRA_DIR="$(dirname "$SCRIPT_DIR")"
ROOT_DIR="$(dirname "$INFRA_DIR")"
COMPOSE_FILE="${NEXUS_COMPOSE_FILE:-$INFRA_DIR/docker-compose.yml}"
BACKUP_DIR="${NEXUS_BACKUP_DIR:-$ROOT_DIR/backups}"

ARCHIVE="${1:-$(find "$BACKUP_DIR/daily" -maxdepth 1 -name 'nexus-*.tar.gz' | sort | tail -n 1)}"
if [ -z "$ARCHIVE" ] || [ ! -f "$ARCHIVE" ]; then
  echo "ERROR: no backup archive found (looked in $BACKUP_DIR/daily)" >&2
  exit 1
fi
echo "Testing restore of $ARCHIVE"

CONTAINER="nexus-restore-test-$$"
WORK_DIR="$(mktemp -d)"
cleanup() {
  docker rm -f "$CONTAINER" > /dev/null 2>&1 || true
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

tar -xzf "$ARCHIVE" -C "$WORK_DIR"
if [ -d "$WORK_DIR/uploads" ]; then
  echo "Uploads in archive: $(find "$WORK_DIR/uploads" -type f | wc -l) file(s)"
else
  echo "WARNING: archive contains no uploads/ directory" >&2
fi

docker run -d --name "$CONTAINER" -e POSTGRES_USER=nexus -e POSTGRES_PASSWORD=restore-test \
  -e POSTGRES_DB=nexus postgres:16-alpine > /dev/null
for _ in $(seq 1 30); do
  # pg_isready passes briefly during the image's init-time temporary server;
  # a real query against the final server is the reliable readiness signal.
  if docker exec "$CONTAINER" psql -U nexus -d nexus -qAtc 'select 1' > /dev/null 2>&1; then
    break
  fi
  sleep 2
done

docker exec -i "$CONTAINER" pg_restore -U nexus -d nexus --no-owner --exit-on-error < "$WORK_DIR/postgres.dump"

# Exact per-table row counts in one query (query_to_xml runs a dynamic count per table).
COUNT_SQL="select table_name || '|' || (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text
  from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name"

docker exec "$CONTAINER" psql -U nexus -d nexus -qAt -c "$COUNT_SQL" > "$WORK_DIR/restored.txt"
docker compose --env-file "$ROOT_DIR/.env" -f "$COMPOSE_FILE" exec -T postgres \
  psql -U nexus -d nexus -qAt -c "$COUNT_SQL" > "$WORK_DIR/live.txt" 2>/dev/null || true

printf '%-28s %10s %10s\n' TABLE RESTORED LIVE
total=0
while IFS='|' read -r table count; do
  live="$(grep "^$table|" "$WORK_DIR/live.txt" | cut -d'|' -f2 || true)"
  printf '%-28s %10s %10s\n' "$table" "$count" "${live:-?}"
  total=$((total + count))
done < "$WORK_DIR/restored.txt"

if [ "$total" -eq 0 ]; then
  echo "FAILED: restore produced an empty database" >&2
  exit 1
fi
echo "OK: restore succeeded ($total rows across $(wc -l < "$WORK_DIR/restored.txt") tables)"
