#!/bin/bash
# One backup of the application database, in PostgreSQL's custom format (restorable with
# pg_restore, selectively if needed). Runs inside the backup container, or by hand:
#   docker compose --env-file .env -f docker/compose.yml exec backup /ops/backup.sh
# Old files beyond BACKUP_KEEP_DAYS are removed after a successful backup only, so a failing
# backup never eats the history.
set -euo pipefail
# Files must not be world-writable (the container default umask is 0); the app reads them read only.
umask 022

dir="${BACKUP_DIR:-/backups}"
keep="${BACKUP_KEEP_DAYS:-14}"
stamp="$(date +%Y%m%d_%H%M%S)"
file="${dir}/tractivity_${stamp}.dump"
partial="${file}.partial"

mkdir -p "$dir"
trap 'rm -f "$partial"' EXIT

pg_dump --format=custom --compress=6 --file="$partial"
# a backup that cannot be read back is not a backup
pg_restore --list "$partial" > /dev/null
mv "$partial" "$file"
trap - EXIT

# files made before the rename (uriage_*) are pruned by the same rule
find "$dir" -maxdepth 1 \( -name 'tractivity_*.dump' -o -name 'uriage_*.dump' \) -type f -mtime "+${keep}" -delete
echo "backup ok: ${file} ($(du -h "$file" | cut -f1)), kept for ${keep} days"
