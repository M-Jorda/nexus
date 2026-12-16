#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INFRA_DIR="$(dirname "$SCRIPT_DIR")"
ROOT_DIR="$(dirname "$INFRA_DIR")"

cd "$INFRA_DIR"

if [ ! -f "$ROOT_DIR/.env" ]; then
  echo "ERROR: .env file not found at $ROOT_DIR/.env"
  echo "Copy .env.example to .env and fill in all values."
  exit 1
fi

export $(grep -v '^#' "$ROOT_DIR/.env" | xargs)

docker compose up -d

echo "Waiting for services to be healthy..."
sleep 5

docker compose ps

echo ""
echo "NEXUS is running:"
echo "  API:   http://localhost:3001"
echo "  Nginx: http://localhost:80"
