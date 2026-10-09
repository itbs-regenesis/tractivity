# Phase 0 report: Foundation

Status: complete. Waiting for the owner to say "lanjut".
The reply sent to the owner follows the seven section format of spec section 19; this file holds the longer working notes (ASSUMPTIONS A25).
Gate: `pnpm verify` exit 0; `pnpm test:e2e` 39 passed, 1 skipped (intentional, desktop only).

## What was built

- **Tooling**: pnpm 12 with exact pins, TypeScript 6.0.3 strict (`noUncheckedIndexedAccess`,
  `exactOptionalPropertyTypes`), Biome, Vitest 5 (unit and integration projects), Playwright
  (Pixel 7 and Desktop Chrome), pre commit hook (lint, typecheck, unit tests), conventional commits.
- **Rules guard** (`pnpm check:rules`): fails on em dashes, geolocation, float money helpers in
  `src/domain`, UPDATE or DELETE of `stock_movements`/`audit_log`, third party hosts and
  `dangerouslySetInnerHTML`. Runs in `pnpm verify`; the rules are unit tested and were proven on
  a planted violation.
- **Design system**: `tokens.css` with `light-dark()` colors (one declaration per color), self
  hosted Plus Jakarta Sans, shadcn/ui kit adapted (48px targets, contrast safe destructive,
  Indonesian labels). WCAG AA contrast is enforced by a unit test over both themes.
- **App shells**: BA (bottom navigation, one column) and supervisor (sidebar on desktop, bottom
  bar plus "Lainnya" sheet on phones), theme toggle, empty, error and offline states. Entries
  for screens not built yet are disabled with "Segera".
- **Server foundation**: typed config that fails fast (Docker secrets via `NAME_FILE`), pino
  logger with redaction, DB pool and ping, `/api/health` (liveness), `/api/ready` (database),
  `proxy.ts` with request ids and a per request nonce CSP, security headers.
- **PWA**: manifest, icons generated from brand tokens, Serwist service worker via
  `@serwist/turbopack` (spike succeeded), offline page.
- **Dev environment**: `pnpm dev:up` starts PostgreSQL 18 in Docker, waits for health, runs Next.
  Bootstrap creates `uriage_migrator` and `uriage_app` roles.
- **Docs**: `CLAUDE.md`, `PLAN`, `ASSUMPTIONS` (A1 to A23), `ARCHITECTURE`, `DESIGN`,
  `DEPENDENCIES`, three ADRs, `README`.

## How to verify

```
pnpm install
pnpm dev:up          # needs Docker Desktop running; open http://localhost:3000
pnpm verify          # rules, lint, typecheck, 88 unit tests, production build
pnpm verify:e2e      # build, then 40 Playwright tests (first time: pnpm exec playwright install chromium)
pnpm perf:bundle     # JS budget per route
```

## Results

| Check | Result |
|---|---|
| Unit tests | 88 passed (6 files): token contrast (52), config, CSP, logger redaction, rules guard, brand sync |
| End to end | 39 passed, 1 skipped, on mobile and desktop; axe WCAG 2.1 AA clean in light and dark |
| Console errors and CSP violations | 0 (every test fails on one) |
| `/api/ready` with database up | 200 `{"database":"ok","migrations":"not_checked"}` |
| `/api/ready` with database stopped | 503 in 0.06 s; `/api/health` stays 200; recovers after restart |
| Role privileges | App role cannot create tables; migrator can; tables created by the migrator are usable by the app role; PUBLIC cannot connect |
| Service worker | Registers with scope `/` in a production standalone build; offline page shown when the network drops; cache holds only `/_next/static/*` and `/~offline` |

### JavaScript budget (prompt section 11: BA routes under 200 KB gzip)

| Route | Files | Compressed JS |
|---|---|---|
| `/` | 9 | 158.5 KB |
| `/ba` | 10 | 175.7 KB |
| `/spv` | 10 | 176.1 KB |

Within budget, but only an empty shell, and the framework baseline is about 117 KB. The Sell
route has roughly 24 KB to spare for its cart, pricing and promo engine. See ASSUMPTIONS A22 for
the identified savings (about 5.5 KB from replacing `SerwistProvider`, lazy loading the scanner,
charts and Dexie). Not yet measured: Lighthouse, interaction latency, API p95 (no features to
measure; planned from the phases that build them).

## Problems found and fixed during the phase

1. `GET /ba` returned 500: icon components were passed from server components into the client
   navigation. Fixed by resolving navigation items on the client by key. Neither `tsc` nor
   `next build` caught it; the e2e suite did.
2. The strict CSP blocked inline `<style>` tags injected at runtime by `sonner` and by Radix's
   scroll lock. `sonner` was removed; the request nonce is handed to Radix through `get-nonce`.
3. The offline fallback did not fire: Serwist fallbacks only run when a matched route fails, so
   document requests now have an explicit `NetworkOnly` route.
4. `upgrade-insecure-requests` would have broken a plain http production check; it now depends on
   `APP_URL` being https.
5. Supply chain: pnpm silently added a release-age exclusion for `lucide-react@1.53.0`; reverted
   and pinned 1.52.0. The shadcn CLI added an unneeded `cn` package and `next-themes`; removed.
6. `next dev` generated an `AGENTS.md` with em dashes; disabled with `agentRules: false`.

## Known gaps

- **No authentication yet** (Phase 2). The entry page links straight to both shells. Do not
  deploy this build anywhere reachable.
- No database schema or migrations yet; `/api/ready` reports migrations as `not_checked`.
- Lighthouse and the production Docker stack are not done (deployment phase).
- None from the prompt: the full text arrived after this phase and is saved as `docs/SPEC.md`; `PLAN.md` now uses its real Phase 5 to 8 definitions (ASSUMPTIONS A1).

## Decisions for the owner to confirm

- Biome instead of ESLint, TypeScript held at 6.0.3, PostgreSQL 18 (A2, A3, A16).
- Whether to reclaim bundle headroom early (A22) or when Sell is built.
