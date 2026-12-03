#!/usr/bin/env bash
# Ships the read model to a VPS and starts it: deploy/up.sh <user@host> [ssh options...]
# Everything lives in ~/reprise on the server under the Compose project "reprise". REPRISE_DB_PORT
# picks the published PostgreSQL port (default 5432) on hosts where that port is taken.
# Generates deploy/.env on the server on first run (random passwords); it never leaves the server.
set -euo pipefail
target="${1:?usage: deploy/up.sh <user@host> [ssh options]}"
shift
root="$(cd "$(dirname "$0")/.." && pwd)"
db_port="${REPRISE_DB_PORT:-5432}"

rsync -az --delete -e "ssh $*" \
  --exclude node_modules --exclude .next --exclude .git --exclude packages/contracts --exclude deploy/.env \
  "$root/" "$target:reprise/"

ssh "$@" "$target" "DB_PORT=$db_port bash -s" <<'REMOTE'
set -eu
cd reprise/deploy
if [ ! -f .env ]; then
  umask 077
  printf "POSTGRES_PASSWORD=%s\nWEB_READER_PASSWORD=%s\nPOSTGRES_PORT=%s\n" "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" "$DB_PORT" > .env
  echo "created deploy/.env"
fi
docker compose up -d --build
docker compose ps
REMOTE
