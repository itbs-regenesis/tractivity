#!/bin/sh
# Runs once, on first start of an empty data directory (docker-entrypoint-initdb.d).
# Creates the application database and the two least-privilege roles:
#   tractivity_migrator  owns the schema and runs migrations
#   tractivity_app       used by the running app: DML only, no DDL
# Schema level grants live in schema-bootstrap.psql (shared with scripts/db-reset.ts). Grants on
# individual tables, including the append only restrictions, are applied by the migrations.
set -eu

: "${APP_DB_NAME:?APP_DB_NAME is required}"
: "${APP_DB_PASSWORD:?APP_DB_PASSWORD is required}"
: "${MIGRATOR_DB_PASSWORD:?MIGRATOR_DB_PASSWORD is required}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v app_db="$APP_DB_NAME" \
  -v app_pw="$APP_DB_PASSWORD" \
  -v mig_pw="$MIGRATOR_DB_PASSWORD" <<'SQL'
CREATE ROLE tractivity_migrator LOGIN PASSWORD :'mig_pw' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE tractivity_app      LOGIN PASSWORD :'app_pw' NOSUPERUSER NOCREATEDB NOCREATEROLE;

CREATE DATABASE :"app_db" OWNER tractivity_migrator;
REVOKE ALL ON DATABASE :"app_db" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"app_db" TO tractivity_app;
SQL

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$APP_DB_NAME" \
  -f /docker-entrypoint-initdb.d/schema-bootstrap.psql
