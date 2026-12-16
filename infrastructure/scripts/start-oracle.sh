#!/usr/bin/env bash
set -euo pipefail

# Production startup on the Oracle Cloud VM — mirrors start.sh but targets
# docker-compose.oracle.yml (no Neo4j container, Caddy instead of nginx).
# Safe to re-run after every `git pull`: it rebuilds, applies any pending
# Prisma migration (a no-op when there is none), then starts everything.
# See _bmad-output/planning-artifacts/oracle-cloud-migration-runbook.md.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INFRA_DIR="$(dirname "$SCRIPT_DIR")"
ROOT_DIR="$(dirname "$INFRA_DIR")"

if [ ! -f "$ROOT_DIR/.env" ]; then
  echo "ERROR: .env file not found at $ROOT_DIR/.env"
  echo "Copy .env.oracle.example to .env (at the repo root) and fill in every value."
  exit 1
fi

compose() {
  docker compose --env-file "$ROOT_DIR/.env" -f "$INFRA_DIR/docker-compose.oracle.yml" "$@"
}

mkdir -p "$ROOT_DIR/apps/api/uploads"

compose build
compose up -d --wait postgres redis

# The runner image has no pnpm — call the Prisma CLI it ships directly.
# Before the api starts, so it never runs against an unmigrated schema.
echo "Applying Prisma migrations ..."
compose run --rm --no-deps -w /app/apps/api api ./node_modules/.bin/prisma migrate deploy

compose up -d --wait
compose ps

NEXUS_DOMAIN="$(grep -E '^NEXUS_DOMAIN=' "$ROOT_DIR/.env" | cut -d= -f2-)"
echo ""
echo "NEXUS is running behind Caddy at: https://${NEXUS_DOMAIN}"
