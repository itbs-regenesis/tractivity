# ADR 0005: Two database roles, SQL migrations, and how the app talks to PostgreSQL

Status: accepted (Phase 1)

## Context

The application database holds stock and money. A bug or an injection in the web app must not be
able to change the schema, switch off a trigger, or rewrite the ledger. Migrations must be
reviewable, repeatable on an empty database and on the previous schema, and runnable by one
command on a fresh server.

## Decision

- **Two roles.** `uriage_migrator` owns the schema and runs migrations only. `uriage_app` is the
  runtime role: no DDL, no TRUNCATE, INSERT and SELECT only on the append only tables, no DELETE
  on sales (ADR 0004, `docs/DATA_MODEL.md`). Neither is a superuser. PUBLIC cannot connect.
- **Bootstrap once.** `docker/db/init/01-roles.sh` creates the roles and the database on first
  start; `schema-bootstrap.psql` sets schema level grants and default privileges. The same file is
  used by `pnpm db:reset` and by the test containers, so production, development and tests share
  one privilege model.
- **Migrations are SQL files in git.** Drizzle generates `0000_schema.sql` from the TypeScript
  schema; what Drizzle cannot express (exclusion constraint, triggers, grants, comments, default
  settings) is hand written in custom migrations. Applied by `pnpm db:migrate` as the migrator.
- **Readiness checks the schema.** `/api/ready` compares the migration history in the database
  with the journal this build shipped with: `current` is ready; `pending` (deploy forgot to
  migrate), `ahead` (code rolled back onto a newer schema) and `unknown` report 503.
- **`db:reset` is development only.** It rebuilds from migrations as the migrator (no superuser
  needed), refuses `NODE_ENV=production`, and refuses a non local host unless forced.
- **Driver.** `postgres` (postgres.js) with Drizzle on top, snake_case columns. Drizzle replaces
  the client's date and JSON serializers; raw queries on the shared client must pass dates and
  JSON as text with a cast, and tests use a separate client for raw SQL.

## Consequences

- A compromised app process cannot alter or delete ledger or audit rows, change the schema, or
  disable triggers (all verified by integration tests against a real PostgreSQL).
- Rolling back application code onto a newer schema is detected instead of failing on the first
  query. Rolling back the schema itself is a restore from backup (Phase 8 runbook), not a
  down migration.
- Deploys need two connection strings (`DATABASE_URL`, `MIGRATOR_DATABASE_URL`); only the
  one shot migrate step receives the second.
- Integration tests and `pnpm verify` need Docker (Testcontainers starts PostgreSQL 18).
