#!/bin/bash
# Updates the running app to the code in this folder, safely: backup first, then build, migrate,
# restart, and wait until the app reports ready. Run on the server, from anywhere:
#   bash docker/ops/update.sh          (add --pull to run "git pull --ff-only" first)
# If the migration fails, the app keeps running the old version, and the backup from step 1 is the
# way back (docker/ops/restore.sh).
set -euo pipefail

cd "$(dirname "$0")/../.."
compose=(docker compose --env-file "${ENV_FILE:-.env}" -f docker/compose.yml)

if [ "${1:-}" = "--pull" ]; then
  echo "0/5 fetching the new code"
  git pull --ff-only
fi

echo "1/5 backup before changing anything"
"${compose[@]}" exec -T backup /ops/backup.sh

echo "2/5 building the new images"
"${compose[@]}" build

echo "3/5 migrating the database"
"${compose[@]}" run --rm migrate

echo "4/5 restarting"
"${compose[@]}" up -d

echo "5/5 waiting for the app to report ready"
for _ in $(seq 1 40); do
  status="$("${compose[@]}" ps --format '{{.Health}}' app 2>/dev/null || true)"
  if [ "$status" = "healthy" ]; then
    echo "Updated. The app is ready."
    exit 0
  fi
  sleep 3
done
echo "The app did not become ready in 2 minutes. Look at: docker compose --env-file .env -f docker/compose.yml logs app" >&2
exit 1
