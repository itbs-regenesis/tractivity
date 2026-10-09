# Uriage Sales

Sales and stock PWA for the Uriage counters inside Guardian outlets. Beauty Advisors record
sales on their phones; supervisors monitor and manage from phone or desktop. Self hosted, no
third party services.

Read `CLAUDE.md` for the product rules and conventions, and `docs/PLAN.md` for the phase plan.

## Requirements

- Node.js 24 and pnpm 12 (`npm install -g pnpm@12.10.1`, or `corepack enable` where allowed)
- Docker (Docker Desktop on Windows) for the development database

## Run it

```bash
pnpm install
pnpm dev:up        # starts PostgreSQL in Docker, waits until healthy, runs next dev
```

Open `http://localhost:3000`. Phase 0 has no login yet; the entry page links to the Beauty
Advisor view (`/ba`) and the supervisor view (`/spv`).

`pnpm dev:down` stops the database. Its data lives in the `uriage-dev-pgdata` Docker volume.

## Check it

```bash
pnpm verify        # rules guard, lint, typecheck, unit tests, production build
pnpm verify:e2e    # build, then Playwright on mobile and desktop viewports
```

First time only: `pnpm exec playwright install chromium`.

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

Phase 0 (foundation) is complete. See `docs/PLAN.md` for what comes next.
