# Uriage Sales

Sales and stock PWA for the Uriage counters inside Guardian outlets. Beauty Advisors record
sales on their phones; supervisors monitor and manage from phone or desktop. Self hosted, no
third party services.

Read `CLAUDE.md` for the product rules and conventions, and `docs/PLAN.md` for the phase plan.

## Requirements

- Node.js 24 and pnpm 12 (`npm install -g pnpm@12.10.1`, or `corepack enable` where allowed)
- Docker (Docker Desktop on Windows) for the development database and the integration tests

## Run it

```bash
pnpm install
pnpm dev:up        # starts PostgreSQL in Docker, waits until healthy, runs next dev
```

Open `http://localhost:3000`. Phase 0 has no login yet; the entry page links to the Beauty
Advisor view (`/ba`) and the supervisor view (`/spv`).

`pnpm dev:down` stops the database. Its data lives in the `uriage-dev_uriage-dev-pgdata` Docker volume.

## Check it

```bash
pnpm verify        # rules guard, lint, typecheck, unit + integration tests (needs Docker), build
pnpm verify:e2e    # build, then Playwright on mobile and desktop viewports
```

First time only: `pnpm exec playwright install chromium`.

Demo data: `pnpm db:seed` loads the 31 sample products, 8 outlets, 2 supervisors (`spv1`, `spv2`)
and 10 BAs (`ba01` to `ba10`), plus eleven demo promotions, targets for this and last month, and 60 days of history (see `docs/PROMO_ENGINE.md`). Every demo account starts with the password `Uriage-Demo-2026` and
is forced to change it at first sign in. `pnpm docs:openapi` regenerates `docs/openapi.json`.

Database: `pnpm db:migrate` applies migrations, `pnpm db:reset` rebuilds the local database from
scratch, `pnpm db:reconcile` checks that every stock balance equals its ledger. Details in
`docs/DATA_MODEL.md`.

Run the production build locally: `pnpm build && pnpm start` (standalone server on port 3000).

## Layout

```
src/domain      pure business logic (no I/O)
src/server      services, config, logging, security helpers
src/app         routes: /ba, /spv, /api, manifest, service worker
src/components  ui kit, app shell, states
src/lib         shared helpers (i18n, theme, brand)
src/styles      tokens.css (rebrand here) and globals.css
tests           unit, integration (from Phase 1), e2e
docker          dev compose and database bootstrap
docs            plan, assumptions, architecture, design, ADRs
```

## Status

Phase 1 (database and domain core) is complete. See `docs/PLAN.md` for what comes next.
