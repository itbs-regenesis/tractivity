# Tractivity

_Regenesis Retail Productivity Tracker._ Productivity measurement app for the Uriage Brand Ambassadors (BA) working at Guardian outlets in
Indonesia. A BA counts opening stock, records each customer purchase and counts closing stock on a
tablet; Managers and SPVs see live results against KPI targets and verify the month against the
Guardian sales report. It is not a point of sale: no prices, promotions, orders, returns or stock
management. Self hosted, no third party services.

Product rules and conventions are in `CLAUDE.md`. The owner's full brief is saved as
`docs/SPEC.md`. Everything is Indonesian on screen; code and docs are English except the user
documents.

| Read this | When |
|---|---|
| `docs/DEPLOY_CEPAT.md` | The short way onto your own server: one installer script, domain, VPN, security (Indonesian) |
| `docs/DEPLOY.md` | Putting it on a server (Indonesian, step by step) |
| `docs/PANDUAN_PENGGUNA.md` | Teaching BA, Manager and SPV (Indonesian, one page each) |
| `docs/REPORT_MVP.md` | What is finished, decided, limited, and what is next |
| `docs/QA_PILOT_TESTING.xlsx` | The QA sheet for the pilot testers (84 cases, bug log, summary); regenerate with `pnpm qa:sheet` |
| `docs/REPORT_VERIFIKASI_PILOT.md` | Verification before the pilot: Docker stack, security scans, test results |
| `docs/REPORT_REVISI_3.md` | The pilot readiness round: what changed, what was tested, what was not |
| `docs/DECISIONS.md` | Why things are the way they are, and how to change them |
| `docs/ARCHITECTURE.md`, `docs/DATA_MODEL.md`, `docs/DESIGN.md`, `docs/DEPENDENCIES.md` | Working on the code |

## Requirements

- Node.js 24 and pnpm 12 (`corepack enable`, or `npm install -g pnpm@12.10.1`)
- Docker (Docker Desktop on Windows) for the development database and the integration tests

## Run it

```bash
pnpm install
pnpm dev:up          # PostgreSQL in Docker, waits until healthy, runs next dev (creates .env first)
pnpm db:migrate      # first time only
pnpm seed:dummy      # demo data: 2 Managers, 1 SPV, 10 BAs, 10 regions, 90 days of history
```

Open `http://localhost:3000`. Demo accounts: `manager1`, `manager2`, `spv1`, `ba01` to `ba10`; the
password and the two factor secret for the staff accounts are printed by `pnpm seed:dummy` (also
`src/server/seed/dummy.ts`). They are for development only and `pnpm purge:dummy` removes exactly
that data. `pnpm dev:down` stops the database.

### Real data for the pilot

Demo data and real data never share a database. To start the pilot with the owner's real data
(31 SKUs, regions, outlets, the BA accounts, the Manager and the SPV; no sales):

```bash
pnpm db:reset        # empty database (development) or use a new one; it refuses to load next to demo data
pnpm pilot:init -- --master "Database BA URIAGE AND STORE.xlsx"        # check only, saves nothing
pnpm pilot:init -- --master "Database BA URIAGE AND STORE.xlsx" --apply --credentials-out secrets/akun-pilot.csv
```

The temporary passwords are printed once and written to `secrets/` (git ignored); hand them out and
delete the file. The Excel file is real data and is git ignored too. On a server the same command runs
in the `tools` container, see `docs/DEPLOY.md` section 9. Other real data goes in through the app (Data
master, Pengguna: CSV import). The first Manager of a real server can also be made with
`pnpm manager:create`.

## Check it

```bash
pnpm verify          # rules guard, lint, typecheck, unit + integration tests (Docker), production build
pnpm verify:e2e      # build, then Playwright (phone and desktop) on the production server
```

First time only: `pnpm exec playwright install chromium`. The end to end run rebuilds its own database
(`tractivity_e2e`) on the development PostgreSQL and never touches the demo data.

Useful: `pnpm lint`, `pnpm typecheck`, `pnpm test:unit`, `pnpm test:integration`, `pnpm test:e2e`,
`pnpm db:reset` (rebuild the local database), `pnpm docs:openapi`, `pnpm registry:generate`,
`pnpm anomalies:run`, `pnpm user:reset-2fa -- --username NAME`.

Security scans (`pnpm security:audit|gitleaks|semgrep|trivy|zap|schemathesis`) and load tests
(`pnpm load:prepare`, `scripts/load`) run locally from Docker; see `docs/TESTING.md`. Two measuring
tools, `pnpm tools:shots` and `pnpm tools:perf`, take screenshots and speed numbers.

## Run the production build

Locally: `pnpm build && pnpm start`. On a server: Docker Compose (`docker/compose.yml`), see
`docs/DEPLOY.md`. Secrets live only in `.env` (copy `.env.example` for development,
`.env.production.example` for a server). Never commit `.env`.

## Layout

```
src/domain      pure logic (KPI engine, anomaly rules, Guardian matching, CSV, time)
src/server      services, auth, HTTP wrapper, jobs, seeds, database schema
src/app         routes: /ba, /dasbor, /api/v1, manifest, service worker
src/components  screens per area, shared UI kit
src/lib         API client, i18n, offline queue, formatting
src/styles      tokens.css (rebrand here) and globals.css
tests           unit, integration (real PostgreSQL), e2e (Playwright)
docker          compose files, database bootstrap, backup and restore scripts
docs            deployment, user guide, report, decisions, architecture
```
