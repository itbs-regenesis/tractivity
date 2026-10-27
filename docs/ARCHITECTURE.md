# Architecture

## Shape

One Next.js app running as a long lived Node server (`output: 'standalone'`) in Docker, in front of
one PostgreSQL database. No serverless, no message broker, no third party service. Tablets reach it
over HTTPS through a Cloudflare Tunnel (or Caddy).

```
Tablet (PWA)  --HTTPS-->  Cloudflare Tunnel / Caddy  -->  Next.js app  -->  PostgreSQL 18
     |                                                        |                  ^
 service worker                                  proxy.ts: request id + CSP      |
 offline outbox (IndexedDB)                      route() -> service -> DB   daily pg_dump
```

Compose services: `db`, `migrate` (one shot), `app`, `backup`, and one of `cloudflared` or `caddy`
(`docker/compose.yml`, steps in `docs/DEPLOY.md`).

## Layers (`src/`)

| Folder | Role | Rule |
|---|---|---|
| `domain/` | Pure logic: KPI engine, periods, anomaly rules, Guardian name matching and reconciliation, CSV parsing, shift and time rules | No framework imports, no I/O, unit tested |
| `server/` | Services (use cases), auth, audit, HTTP wrapper, jobs, seeds | Services own transactions and write audit records |
| `app/api/v1/` | Thin HTTP adapters, one folder per resource | Declared with `route()`: roles, Zod schemas, handler. No business logic |
| `app/ba/`, `app/dasbor/` | UI for BA, and for Manager and SPV | URL prefixes; the server enforces roles, hiding is only courtesy |
| `components/` | `ba/`, `dash/`, `auth/`, `account/`, `kpi/`, `charts/`, `sync/`, `app-shell/`, `ui/` | All text from `lib/i18n` (Indonesian) |
| `lib/` | API client and schemas, i18n, offline queue, formatting, polling hooks | |

## A request

1. `src/proxy.ts` runs for every page and API request: it keeps or mints `x-request-id`, creates a
   nonce and sets a strict CSP (and HSTS in production). Pages are therefore rendered per request.
2. `route()` in `src/server/http/api.ts` wraps every API handler. In order: CSRF check (Origin must
   match `APP_URL`, plus the `x-requested-with` header on writes), session lookup, forced password
   change and 2FA enrolment gates, **role check** (`access` is a list of roles, taken from
   `server/http/roles.ts`), rate limit on writes, Zod validation of body, query and params, the
   handler, error mapping (stable codes, Indonesian messages on the client).
3. Handlers call a service in `server/services`. A service opens a transaction, applies the
   business rules, writes to `audit_log` and returns a DTO.
4. `docs/openapi.json` is generated from the same declarations (`pnpm docs:openapi`), and a
   generated registry (`pnpm registry:generate`) lets the authorization test visit every route.

## Authorization

Three roles (`MANAGER`, `SPV`, `BA`), defined once in `server/http/roles.ts`. The capability matrix
from the spec is tested cell by cell (`tests/integration/authorization.test.ts`): every route is
called with every role, and every "no" must be a 403. Rules inside services add to this: the SPV
cannot create, change or promote Manager or SPV accounts; a BA only sees and changes their own work
and only on the current day.

## Work day, sales and the offline queue

- A BA opens a **shift** (one per BA per day, one BA per outlet per day) with the opening count, sells
  (each sale has lines and a `client_uuid`), and closes the shift with the closing count.
- The server decides time. `resolveOccurredAt` trusts the device clock only within 24 hours back and
  10 minutes ahead; `business_date` follows in Asia/Jakarta. Large device or server differences raise
  an anomaly instead of being rejected.
- The browser keeps an **outbox** per user in IndexedDB (`src/lib/offline`). Items are open, sale and
  close, sent in order. A network error or 5xx keeps the item and retries (on reconnect, on
  visibility change, every 15 seconds); a 4xx marks it failed and visible. `client_uuid` makes every
  send idempotent, so a lost answer cannot create a second sale. `/ba/*` screens overlay pending
  items on the server data so the BA sees them at once.

## KPI engine

`src/domain/kpi` is pure. A KPI is a fixed metric (units, units per product or range, transactions,
units per transaction, active days) over a period (day, week, month, date range). Targets attach
with a scope (`BA_OUTLET` over `BA` over `OUTLET` over `ALL`), a weight, a cap and an optional
proportional adjustment for days off. KPIs and targets are **versioned** (`valid_from`, exclusive
`valid_to`), so changing a target never rewrites a past period; a retroactive change is explicit,
needs a reason and is audited. `evaluateBa` produces actual, target, percentage, status colour and a
weighted combined score. Colours come from settings (default red below 70, green from 100).

## Guardian verification

The Manager uploads the monthly report (CSV or XLSX, 5 MB). The sheet is stored as a grid; the
Manager maps columns (templates are saved), names are matched (normalised, bigram similarity plus
shared words, a guard on numbers; very similar names are matched automatically, doubtful ones need
a click and are remembered as aliases). Finalizing runs the reconciliation per outlet, product and
month: `verified = min(claimed, Guardian)`, allocated back to BAs by largest remainder. Until a
month is final every number for it is labelled "Sementara (belum diverifikasi)". Nothing decides
anything automatically.

## Anomalies

Seven rules in `src/domain/anomaly/rules.ts` (stock increase, claim above stock difference, burst of
transactions, outside opening hours, delayed sync, BA far above the others, unclosed day), computed
when work is saved and by a job every 15 minutes (`src/server/jobs.ts`, started from
`instrumentation.ts`, switch off with `ANOMALY_JOB=off`). Thresholds are settings. A flag is only
shown, never acted on, and clears itself once the data is corrected.

## Security

argon2id passwords (at least 10 characters, common passwords refused), httpOnly SameSite cookies
with only a token hash stored, lockout per username and per address, forced first password change,
TOTP 2FA for Manager and SPV with replay protection and recovery codes, strict CSP with a nonce, no
inline scripts, no external origin (every e2e test fails on a foreign request), upload limits and
signature checks, append only audit trail enforced by privileges and triggers.

## Dashboard

Live data by polling every 15 seconds (`usePoll`); a separate push channel was not needed for 13
users. Charts are lazy (`next/dynamic`) and only load on the dashboard; every chart has a table
view. Tables sort and scroll inside their own region.

## Tests

| Layer | Where | What |
|---|---|---|
| Unit | `tests/unit` | KPI engine, periods, anomaly rules, Guardian matching and reconciliation, CSV, TOTP, tokens contrast |
| Integration | `tests/integration` | Real PostgreSQL 18 (Testcontainers) with the production roles: constraints, authorization matrix, auth and 2FA, work day, KPI against independent SQL, analytics, anomalies, Guardian, master data, demo data |
| End to end | `tests/e2e` | Production build on a separate database: sign in, 2FA, a whole BA day, offline and lost answer, dashboards by role, live view, PWA, WCAG, layout at four widths |
