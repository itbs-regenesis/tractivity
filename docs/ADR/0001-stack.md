# ADR 0001: Self hosted Next.js and PostgreSQL stack

Status: accepted (Phase 0)

## Context

The client runs the server on premise and wants all data to stay on company hardware, with no
third party database, analytics or telemetry. Field devices are Android phones on mobile data or
Guardian wifi. About 12 users, but the model should reach hundreds of outlets without redesign.
Stock and money accuracy matter more than speed of delivery.

## Decision

- One Next.js app (App Router, `output: 'standalone'`) as a long lived Node server in Docker,
  behind a TLS terminating proxy. No serverless, no broker.
- PostgreSQL 18 as the single store, including the append only stock ledger and `LISTEN/NOTIFY`
  for realtime. Drizzle ORM with SQL migrations committed to git, plus hand written SQL for
  constraints, triggers and grants that Drizzle cannot express.
- `postgres` (postgres.js) as the driver, for built in `LISTEN` with automatic reconnect.
- Zod 4 as the single source of truth for API contracts and configuration.
- TypeScript 6.0.3 in strict mode with `noUncheckedIndexedAccess` and
  `exactOptionalPropertyTypes`. Not 7.x: it has no JS compiler API that `next build` needs.
- Biome for lint and format. Extra mechanical rules in `scripts/check-rules.ts`.
- Vitest for unit and integration tests, Playwright for end to end on mobile and desktop.
- pnpm with exact pins, install scripts denied by default, and pnpm's release age gate kept on.

## Consequences

- Everything runs on one machine and one `docker compose up`; backups are one `pg_dump`.
- Pages are rendered per request (a nonce CSP requires it). Acceptable for an authenticated app.
- Drizzle 1.0 is still a release candidate, so the stable 0.45 line is used.
- Some behavior (append only ledger, role grants, exclusion constraints) lives in SQL migrations
  and is covered by integration tests rather than by the ORM types.
- A single app instance serves SSE. Scaling out later works because each instance can `LISTEN`.
