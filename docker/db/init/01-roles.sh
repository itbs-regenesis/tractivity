#!/bin/sh
# Runs once, on first start of an empty data directory (docker-entrypoint-initdb.d).
# Creates the application database and the two least-privilege roles:
#   uriage_migrator  owns the schema and runs migrations
#   uriage_app       used by the running app: DML only, no DDL
# Grants on individual tables (including the append only restrictions) are applied by the
# migrations in Phase 1, because the tables do not exist yet.
set -eu

: "${APP_DB_NAME:?APP_DB_NAME is required}"
: "${APP_DB_PASSWORD:?APP_DB_PASSWORD is required}"
: "${MIGRATOR_DB_PASSWORD:?MIGRATOR_DB_PASSWORD is required}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v app_db="$APP_DB_NAME" \
  -v app_pw="$APP_DB_PASSWORD" \
  -v mig_pw="$MIGRATOR_DB_PASSWORD" <<'SQL'
CREATE ROLE uriage_migrator LOGIN PASSWORD :'mig_pw' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE uriage_app      LOGIN PASSWORD :'app_pw' NOSUPERUSER NOCREATEDB NOCREATEROLE;

CREATE DATABASE :"app_db" OWNER uriage_migrator;
REVOKE ALL ON DATABASE :"app_db" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"app_db" TO uriage_app;
SQL

# Schema level setup inside the application database.
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$APP_DB_NAME" <<'SQL'
-- Nobody but the owner may create objects in the public schema.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO uriage_app;
GRANT ALL ON SCHEMA public TO uriage_migrator;

-- Tables created later by the migrator are readable and writable by the app role by default.
-- Append only tables are narrowed explicitly in the Phase 1 migration.
ALTER DEFAULT PRIVILEGES FOR ROLE uriage_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO uriage_app;
ALTER DEFAULT PRIVILEGES FOR ROLE uriage_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO uriage_app;
SQL
