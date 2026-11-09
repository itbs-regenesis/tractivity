#!/bin/bash
# Puts a backup file back as the live database. The current database is REPLACED, but kept under
# another name until you remove it yourself, so a bad restore can be undone.
# Run on the server, from the repository root:
#   bash docker/ops/restore.sh backups/tractivity_20261027_020000.dump
# It asks you to type RESTORE first, stops the app, restores into a NEW database next to the live
# one, checks it, swaps the two names, applies any newer migrations, and starts the app again. If
# anything fails before the swap, the live database was never touched.
set -euo pipefail

file="${1:-}"
if [ -z "$file" ] || [ ! -f "$file" ]; then
  echo "usage: bash docker/ops/restore.sh <backup file, for example backups/tractivity_20261027_020000.dump>" >&2
  exit 1
fi

cd "$(dirname "$0")/../.."
compose=(docker compose --env-file "${ENV_FILE:-.env}" -f docker/compose.yml)
psql_admin=("${compose[@]}" exec -T db psql -v ON_ERROR_STOP=1 -q -U postgres)
incoming="tractivity_incoming"
stamp="$(date +%Y%m%d_%H%M%S)"
old="tractivity_before_restore_${stamp}"

echo "This replaces the live database with: $file"
read -r -p "Type RESTORE to continue: " answer
[ "$answer" = "RESTORE" ] || { echo "Cancelled."; exit 1; }

"${compose[@]}" exec -T backup pg_restore --list "/backups/$(basename "$file")" > /dev/null \
  || { echo "That file cannot be read as a backup. Nothing was changed." >&2; exit 1; }

drop_incoming() {
  "${psql_admin[@]}" -d postgres -c "DROP DATABASE IF EXISTS ${incoming} WITH (FORCE)" > /dev/null 2>&1 || true
}
trap 'drop_incoming' ERR

echo "1/6 stopping the app"
"${compose[@]}" stop app

echo "2/6 restoring into a new database next to the live one"
"${psql_admin[@]}" -d postgres \
  -c "DROP DATABASE IF EXISTS ${incoming} WITH (FORCE)" \
  -c "CREATE DATABASE ${incoming} OWNER tractivity_migrator" \
  -c "REVOKE ALL ON DATABASE ${incoming} FROM PUBLIC" \
  -c "GRANT CONNECT ON DATABASE ${incoming} TO tractivity_app"
# Order matters: the data goes in BEFORE the schema level setup. That setup grants the app role
# full access to every table created afterwards, and a dump only adds privileges, it never takes
# them away, so restoring into a database that already had it would quietly undo the append only
# protection of audit_log and sale_items.
"${compose[@]}" exec -T db pg_restore -U postgres -d "${incoming}" --no-owner \
  --role=tractivity_migrator --exit-on-error < "$file"
"${psql_admin[@]}" -d "${incoming}" -f /docker-entrypoint-initdb.d/schema-bootstrap.psql

echo "3/6 checking the restored database"
history_open="$("${compose[@]}" exec -T db psql -U postgres -d "${incoming}" -tAc \
  "select has_table_privilege('tractivity_app','audit_log','UPDATE') or has_table_privilege('tractivity_app','sale_items','DELETE') or has_table_privilege('tractivity_app','sales','DELETE')")"
if [ "$history_open" != "f" ]; then
  echo "STOP: after the restore the app role could change history. The live database was not touched." >&2
  false
fi
"${compose[@]}" exec -T db psql -U postgres -d "${incoming}" -tAc "select 'users: ' || count(*) from users"

echo "4/6 swapping: the live database becomes ${old}, the restored one becomes tractivity"
trap - ERR
"${psql_admin[@]}" -d postgres \
  -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('tractivity', '${incoming}') AND pid <> pg_backend_pid()" \
  > /dev/null
"${psql_admin[@]}" -d postgres \
  -c "ALTER DATABASE tractivity RENAME TO ${old}" \
  -c "ALTER DATABASE ${incoming} RENAME TO tractivity"

echo "5/6 applying newer migrations, if this build has any"
"${compose[@]}" run --rm migrate

echo "6/6 starting the app"
"${compose[@]}" up -d app

echo "Restored from $file."
echo "The database that was live before is still there as ${old}. Once you are sure all is well:"
echo "  docker compose --env-file .env -f docker/compose.yml exec db psql -U postgres -c 'DROP DATABASE ${old}'"
