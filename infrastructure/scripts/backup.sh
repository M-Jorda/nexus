#!/usr/bin/env bash
set -euo pipefail

# Backs up everything NEXUS can't recompute: the Postgres database (source of
# truth for all entries, including embeddings — architecture.md: "Neo4j stores
# topology only, never embeddings", so the Idea Graph can always be rebuilt from
# Postgres) and the API's uploads/ directory (voice-note audio files).
#
# Retention is grandfather-father-son, pruned by COUNT, never by age — a PC left
# off for a month must not come back and delete every backup it has:
#   daily/   one archive per day, newest 7 kept
#   weekly/  first archive of each ISO week, newest 4 kept
#   monthly/ first archive of each month, newest 12 kept
#   manual/  earlier same-day archives, set aside when a later run replaces
#            daily/'s one for that day (a second run must never destroy the
#            first — it did on 2026-09-23), newest 10 kept
#
# The whole tree is then mirrored to NEXUS_BACKUP_MIRROR_DIR (a second physical
# disk or a NAS mount) so losing the machine's main disk doesn't lose the backups.
# Set it to an empty string on a machine with no second disk (the Oracle VM) to
# skip the mirror — unset means the PC's default below, empty means none.
#
# Scheduled by infrastructure/systemd/nexus-backup.timer (see install-backup-timer.sh).
# Restore drill: infrastructure/scripts/restore-test.sh

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INFRA_DIR="$(dirname "$SCRIPT_DIR")"
ROOT_DIR="$(dirname "$INFRA_DIR")"

COMPOSE_FILE="${NEXUS_COMPOSE_FILE:-$INFRA_DIR/docker-compose.yml}"
BACKUP_DIR="${NEXUS_BACKUP_DIR:-$ROOT_DIR/backups}"
MIRROR_DIR="${NEXUS_BACKUP_MIRROR_DIR-/mnt/m/Backups/NEXUS}"
UPLOADS_DIR="${NEXUS_UPLOADS_DIR:-$ROOT_DIR/apps/api/uploads}"
KEEP_DAILY="${NEXUS_BACKUP_KEEP_DAILY:-7}"
KEEP_WEEKLY="${NEXUS_BACKUP_KEEP_WEEKLY:-4}"
KEEP_MONTHLY="${NEXUS_BACKUP_KEEP_MONTHLY:-12}"
KEEP_MANUAL="${NEXUS_BACKUP_KEEP_MANUAL:-10}"

if [ ! -f "$ROOT_DIR/.env" ]; then
  echo "ERROR: .env file not found at $ROOT_DIR/.env" >&2
  exit 1
fi

compose() {
  docker compose --env-file "$ROOT_DIR/.env" -f "$COMPOSE_FILE" "$@"
}

# The timer catches up missed runs at boot (Persistent=true), when the
# postgres container may still be starting — wait for it instead of failing.
echo "Waiting for postgres ..."
for _ in $(seq 1 60); do
  if compose exec -T postgres pg_isready -U nexus -q 2>/dev/null; then
    break
  fi
  sleep 5
done
compose exec -T postgres pg_isready -U nexus -q

mkdir -p "$BACKUP_DIR/daily" "$BACKUP_DIR/weekly" "$BACKUP_DIR/monthly" "$BACKUP_DIR/manual"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

echo "Dumping Postgres ..."
compose exec -T postgres pg_dump -U nexus -Fc nexus > "$WORK_DIR/postgres.dump"
# A truncated or empty dump must never replace a good backup.
compose exec -T postgres pg_restore --list < "$WORK_DIR/postgres.dump" > /dev/null

if [ -d "$UPLOADS_DIR" ]; then
  cp -a "$UPLOADS_DIR" "$WORK_DIR/uploads"
else
  echo "WARNING: uploads directory $UPLOADS_DIR not found, archiving the database only" >&2
fi

TODAY="$(date +%Y-%m-%d)"
DAILY_FILE="$BACKUP_DIR/daily/nexus-$TODAY.tar.gz"
tar -czf "$DAILY_FILE.partial" -C "$WORK_DIR" .
if [ -f "$DAILY_FILE" ]; then
  # Keep the earlier same-day archive (named by the time it was made).
  EARLIER="$BACKUP_DIR/manual/nexus-$TODAY-$(date -r "$DAILY_FILE" +%H%M%S).tar.gz"
  mv "$DAILY_FILE" "$EARLIER"
  echo "Kept the earlier archive of today as $EARLIER"
fi
mv "$DAILY_FILE.partial" "$DAILY_FILE"
echo "Created $DAILY_FILE ($(du -h "$DAILY_FILE" | cut -f1))"

WEEKLY_FILE="$BACKUP_DIR/weekly/nexus-$(date +%G-W%V).tar.gz"
[ -f "$WEEKLY_FILE" ] || cp "$DAILY_FILE" "$WEEKLY_FILE"
MONTHLY_FILE="$BACKUP_DIR/monthly/nexus-$(date +%Y-%m).tar.gz"
[ -f "$MONTHLY_FILE" ] || cp "$DAILY_FILE" "$MONTHLY_FILE"

# File names sort chronologically, so everything past the newest N goes.
prune() {
  local dir="$1" keep="$2"
  find "$dir" -maxdepth 1 -name 'nexus-*.tar.gz' | sort -r | tail -n "+$((keep + 1))" | while read -r old; do
    echo "Pruning $old"
    rm -f "$old"
  done
}
prune "$BACKUP_DIR/daily" "$KEEP_DAILY"
prune "$BACKUP_DIR/weekly" "$KEEP_WEEKLY"
prune "$BACKUP_DIR/monthly" "$KEEP_MONTHLY"
prune "$BACKUP_DIR/manual" "$KEEP_MANUAL"

if [ -n "$MIRROR_DIR" ]; then
  # An unplugged drive or unmounted NAS leaves the path resolving to the root
  # filesystem — fail loudly rather than "mirror" onto the very disk we're
  # protecting against.
  existing="$MIRROR_DIR"
  while [ ! -e "$existing" ]; do existing="$(dirname "$existing")"; done
  if [ "$(findmnt -n -o TARGET -T "$existing")" = "/" ]; then
    echo "ERROR: $MIRROR_DIR is not on a mounted drive — local backup kept, mirror NOT updated" >&2
    exit 2
  fi
  mkdir -p "$MIRROR_DIR"
  # -rt (no -a): Windows drives mounted in WSL don't hold Unix owners/perms.
  rsync -rt --delete --modify-window=2 --exclude '*.partial' "$BACKUP_DIR/" "$MIRROR_DIR/"
  echo "Mirrored to $MIRROR_DIR"
fi

echo "Backup complete."
