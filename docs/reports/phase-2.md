# Phase 2 report: Auth, users, outlets, products, active outlet

Status: complete. Waiting for the owner to say "lanjut".
Gate: `pnpm verify` green (193 unit + 289 integration tests, production build); `pnpm test:e2e`
114 passed; `pnpm perf:bundle` 161.4 KB gzip per route against the 200 KB budget.

## What was built

- Sessions, sign in, forced password change, throttle, device list and revoke (ADR 0006).
- 22 `/api/v1` operations behind `route()`, OpenAPI in `docs/openapi.json`.
- Authorization matrix test over every registered route.
- Outlet sessions with the lazy business day end, picker, header chip.
- Master data for the supervisor: products, outlets, users (with password reset shown once),
  outlet prices; CSV importer with dry run; `data/products.sample.csv` (31 SKUs, valid EAN-13).
- Audit logging for every change; `pnpm db:seed` for demo data.

## How to verify

```
pnpm dev:up && pnpm db:migrate && pnpm db:seed
pnpm verify && pnpm test:e2e
```
Sign in as `spv1` / `Uriage-Demo-2026`, open Data master, import the sample CSV.

## Notable findings

- A real race in outlet selection (concurrent selects violated the one open session index) was
  found by a concurrency test and fixed by locking the user row.
- The axe check found inactive tab text under 4.5:1 contrast; fixed with the muted token.
- Finishing a password change revokes the other sessions, which broke parallel e2e tests that
  shared an account; global setup now settles shared accounts (A45).
