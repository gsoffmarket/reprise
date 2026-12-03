#!/usr/bin/env bash
# Ships the read model to a VPS and starts it: deploy/up.sh <user@host> [ssh options...]
# Generates deploy/.env on the server on first run (random passwords) and prints the web app's
# DATABASE_URL once, for the hosting provider's environment settings.
set -euo pipefail
target="${1:?usage: deploy/up.sh <user@host> [ssh options]}"
shift
root="$(cd "$(dirname "$0")/.." && pwd)"

rsync -az --delete -e "ssh $*" \
  --exclude node_modules --exclude .next --exclude .git --exclude packages/contracts --exclude deploy/.env \
  "$root/" "$target:reprise/"

ssh "$@" "$target" 'set -eu
cd reprise/deploy
if [ ! -f .env ]; then
  umask 077
  printf "POSTGRES_PASSWORD=%s\nWEB_READER_PASSWORD=%s\n" "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" > .env
  echo "created deploy/.env"
fi
docker compose up -d --build
docker compose ps'
