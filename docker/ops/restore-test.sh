#!/bin/bash
# Proves that a backup can be restored, WITHOUT touching the live database: restores the file into
# a scratch database, counts the main tables, and drops the scratch database again. Do this after
# setting up backups, and again every few months.
#   bash docker/ops/restore-test.sh backups/tractivity_20261027_020000.dump
set -euo pipefail

file="${1:-}"
if [ -z "$file" ] || [ ! -f "$file" ]; then
  echo "usage: bash docker/ops/restore-test.sh <backup file>" >&2
  exit 1
fi

cd "$(dirname "$0")/../.."
compose=(docker compose --env-file "${ENV_FILE:-.env}" -f docker/compose.yml)
scratch="tractivity_restore_test"

cleanup() {
  "${compose[@]}" exec -T db psql -q -U postgres -d postgres \
    -c "DROP DATABASE IF EXISTS ${scratch} WITH (FORCE)" > /dev/null
}
trap cleanup EXIT

"${compose[@]}" exec -T db psql -v ON_ERROR_STOP=1 -q -U postgres -d postgres \
  -c "DROP DATABASE IF EXISTS ${scratch} WITH (FORCE)" \
  -c "CREATE DATABASE ${scratch} OWNER tractivity_migrator"
# The data goes in before the schema level setup (see the note in restore.sh): that setup grants the
# app role full access to tables created afterwards, which a dump cannot take away again.
"${compose[@]}" exec -T db pg_restore -U postgres -d "${scratch}" --no-owner \
  --role=tractivity_migrator --exit-on-error < "$file"
"${compose[@]}" exec -T db psql -v ON_ERROR_STOP=1 -q -U postgres -d "${scratch}" \
  -f /docker-entrypoint-initdb.d/schema-bootstrap.psql

history_open="$("${compose[@]}" exec -T db psql -U postgres -d "${scratch}" -tAc \
  "select has_table_privilege('tractivity_app','audit_log','UPDATE') or has_table_privilege('tractivity_app','sale_items','DELETE') or has_table_privilege('tractivity_app','sales','DELETE')")"
if [ "$history_open" != "f" ]; then
  echo "FAILED: after the restore the app role may change history (privileges are wrong)." >&2
  exit 1
fi

echo "Restored $file into a scratch database. Row counts:"
"${compose[@]}" exec -T db psql -U postgres -d "${scratch}" -c "
  select 'users' as tabel, count(*) from users
  union all select 'shifts', count(*) from shifts
  union all select 'sales', count(*) from sales
  union all select 'sale_items', count(*) from sale_items
  union all select 'audit_log', count(*) from audit_log
  order by 1"
echo "Restore test passed. The scratch database is removed."
