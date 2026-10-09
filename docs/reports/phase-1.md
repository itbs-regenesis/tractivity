# Phase 1 report: Database and domain core

Status: complete. Waiting for the owner to say "lanjut".
Gate: `pnpm verify` exit 0 (162 unit + 67 integration tests, production build); `pnpm test:e2e`
47 passed, 1 skipped (intentional, desktop only). The reply sent to the owner follows spec
section 19; this file holds the working notes.

## What was built

- **Schema**: 24 tables (`docs/DATA_MODEL.md`) with the business rules as CHECK constraints, five
  migrations (generated base schema plus hand written constraints, triggers, privileges,
  comments and default settings).
- **Protection in two layers**: the app role has only INSERT and SELECT on the ledger, audit log,
  sale lines, order promotions and opening counts, and cannot delete sales; triggers stop UPDATE,
  DELETE and TRUNCATE for everyone, including the table owner.
- **Ledger** (`recordMovements`): row locks in one sorted order, all or nothing, exact Indonesian
  error `Stok tidak cukup: tersisa N`; `reconcile` and `pnpm db:reconcile`.
- **Receipt counter** (`nextReceiptNo`), numbered per outlet per business day.
- **Domain libraries**: money (integer rupiah, half up rounding, basis points, largest
  remainder), Asia/Jakarta dates, ledger rules, typed errors; Indonesian format helper and error
  messages.
- **Tooling**: `db:generate`, `db:migrate`, `db:reset`, `db:reconcile`; `/api/ready` now verifies
  the migration history; a stricter rules guard (no ad hoc number or date formatting).
- **Tests**: unit + property tests for the domain; integration tests on a real PostgreSQL 18
  (Testcontainers, production role bootstrap).

## How to verify

```
pnpm dev:up                      # Docker running; dev database on localhost:5432
pnpm db:reset                    # rebuilds the local database from the migrations
pnpm db:reconcile                # "OK, 0 positions, zero drift"
pnpm verify                      # includes 67 integration tests (needs Docker, ~30 s)
pnpm test:e2e                    # after pnpm build
curl http://localhost:3000/api/ready   # {"status":"ready","checks":{"database":"ok","migrations":"current"}}
```

## Evidence

| Check | Result |
|---|---|
| Unit tests | 162 passed, 11 files (money, dates, ledger rules, formats, config, CSP, logger, rules guard, migration status, tokens, brand) |
| Integration tests | 67 passed, 7 files: migrations (empty, upgrade from a previous schema, idempotent), constraints, append only, ledger, concurrency, property, receipts |
| Race test | Last unit sold by two BAs, 8 rounds: exactly one wins every time. 20 racers on 5 units: exactly 5 sell. Repeated 3 times, stable |
| Mutation checks | Removing `FOR UPDATE`: 5 tests fail. Removing the sorted lock order: the deadlock test fails with a real PostgreSQL deadlock. Service restored byte for byte |
| Property test | 40 random sequences of single and batch movements across 2 outlets x 3 SKUs: database equals the model, never negative, zero drift |
| Coverage | `src/domain`: 100% lines, 100% functions, 98.7% statements. Ledger service 100% of lines, reconcile 100%, receipt 100% of lines (via integration tests) |
| e2e | 47 passed, 1 skipped; `/api/ready` = 200 `migrations: current` from the standalone server |
| Bundle | `/` 158.6 KB, `/ba` 175.8 KB, `/spv` 176.2 KB gzip (unchanged, server work only); budget 200 KB |

## Problems found and fixed during the phase

1. pnpm again added a release age exclusion (`drizzle-orm@0.45.4`). Removed; the stale lockfile
   entries were deleted and `0.45.3` pinned (A27).
2. Drizzle replaces the date and JSON serializers of the postgres.js client it wraps, so raw
   queries on a shared client cannot take `Date` parameters. Found by the first integration run;
   tests use separate clients and the rule is documented (A35, ADR 0005).
3. Several of my own test assertions were wrong, not the database: PostgreSQL reports only one of
   several violated CHECKs (alphabetically first), and a string passed as `jsonb` became a JSON
   string. Fixed by asserting what is actually guaranteed. A case that "passed for the wrong
   reason" (a string instead of an array) was caught and rewritten to test what its name says.
4. Dead code (`isRupiah`) and a wrong assertion about `positionKey` were removed during the
   coverage pass.

## Known gaps

- No seed yet (`db:seed` arrives in Phase 2); tests build their own data.
- `AppError` has three codes; more are added by the phases that throw them.
- Percentages are parsed to basis points but not yet used (first user is the promo engine).
- Integration tests and `pnpm verify` need Docker running.
- Lighthouse, interaction latency and API p95 still have nothing to measure.

## Decisions for the owner to confirm

- Default `idle_hours_threshold` of 4 hours and `is_demo_data` false (A37).
- Nothing blocks Phase 2.
