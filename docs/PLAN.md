# Plan: Uriage x Guardian Sales and Stock PWA

## Context

Greenfield build of a self hosted PWA for the Uriage sales team (10 BA, 2 spv) at Guardian outlets: per outlet stock ledger, POS style selling with a deterministic promotion engine, targets, supervisor analytics, offline outbox, realtime, push, Docker on premise. The master prompt makes correctness of stock and money the top priority and requires phased delivery with a hard stop after each phase ("lanjut" from the owner).

Workspace `c:\01_Workspace\Projects\App for Uriage Guardian` is empty and not a git repo. Nothing to reuse. On approval of this plan, the first action is to copy it (English, trimmed) to `docs/PLAN.md` in the repo and begin Phase 0 only.

## Things the owner must know before we start

1. **RESOLVED (revision 1, 2026-10-09).** The first paste of the master prompt was cut off in the middle of Phase 5. The owner then sent the full text, which is saved verbatim as `docs/SPEC.md`. Phases 5 to 8 below are now the owner's real definitions, and the inferred versions are gone. The full text also added section 17 (Definition of Done), section 18 (edge case checklist) and section 19 (mandatory phase report format); they are tracked in `CLAUDE.md` and `docs/EDGE_CASES.md`.
2. **Docker Desktop is installed (v29.7.2) but its daemon is not running.** Phase 0 (dev PostgreSQL) and Phase 1 (Testcontainers integration tests) need it. I will ask you to start it when Phase 0 reaches that step.
3. **pnpm is not installed.** Node 24.19.0, npm 11.17.0, git 2.55 are present. I will enable pnpm through `corepack` and pin it in `packageManager`. If corepack needs admin rights on this machine, fallback is `npm i -g pnpm`. This changes your global toolchain, so I will do it only after plan approval.
4. `make` is probably absent on this Windows host. Every Makefile command gets a `pnpm` script equivalent; the Makefile is for the Linux server.

## Verified stack pins (checked against the npm registry on 2026-10-09)

| Area | Choice | Version | Note |
|---|---|---|---|
| Runtime | Node.js | 24 LTS (image `node:24-bookworm-slim`) | glibc, not Alpine, to avoid musl trouble with native modules |
| Package manager | pnpm | 12.10.1 | via corepack |
| Language | TypeScript | **6.0.3**, not 7.0.2 | 7.x is the native port; Next's build type check uses the TS JS API and typescript-eslint caps at <6.1. Revisit later |
| Framework | Next.js + React | 16.4.0 + 19.3.0 | Turbopack default; `proxy.ts` replaces `middleware.ts` (confirm in docs) |
| DB | PostgreSQL | **18** (18.6) | 19 is still beta. UUIDv7 still generated in app |
| ORM | drizzle-orm / drizzle-kit | 0.45.4 / 0.31.11 | stable line. 1.0 is only rc, skip |
| Driver | postgres (postgres.js) | 3.4.9 | built in `LISTEN` with auto reconnect, tagged SQL |
| Validation | zod | 4.6.5 | v4 API. Check OpenAPI generator support in Phase 2 |
| CSS | tailwindcss + shadcn/ui | 4.3.3 | tokens via `src/styles/tokens.css` + `@theme` |
| Data | @tanstack/react-query | 5.104.1 | |
| Charts | recharts | 3.10.1 | themed from tokens, validate palette with the dataviz skill |
| Motion | motion | 14.0.0 | functional only |
| PWA | serwist + **@serwist/turbopack** | 9.5.13 | `@serwist/next` is webpack based and does not register under Turbopack builds. Needs `esbuild` peer. **Spike in Phase 0**: SW registers in a `standalone` production build; fallback is `next build --webpack` with `@serwist/next` |
| Offline | dexie | 4.4.6 | |
| Auth hash | @node-rs/argon2 | 2.2.2 | prebuilt binaries, no node-gyp in Docker. Must be in `serverExternalPackages` |
| Push | web-push | 3.6.7 | |
| Logs | pino | 10.4.0 | |
| Export | exceljs | 4.4.0 | streamed |
| IDs | uuid (v7) | 14.0.2 | |
| Barcode | BarcodeDetector, fallback @zxing/browser + @zxing/library | 0.2.1 / 0.23.0 | lazy loaded |
| Lint/format | **Biome** | 2.5.15 | one tool instead of ESLint + Prettier + typescript-eslint. Fewer deps, matches "minimal dependencies" |
| Tests | vitest 5.0.3, @playwright/test 1.64.0, fast-check 4.10.2, @testcontainers/postgresql 12.2.0, @axe-core/playwright 4.13.0 | | |
| Font | @fontsource-variable/plus-jakarta-sans | latest | self hosted, no CDN |
| Proxy | Caddy | pinned by digest in Phase 8 | auto TLS, easy Cloudflare Tunnel variant |
| Hooks | simple-git-hooks | latest | tiny, runs lint + typecheck + unit |

All versions get pinned exactly (no carets) and the lockfile is committed. Each library's current docs are read (or its types in `node_modules`) before first use, especially Next 16 (`proxy.ts`, nonce CSP, `output: standalone`), Zod 4, Drizzle 0.45 (exclusion constraints and triggers need hand written SQL), Serwist turbopack, Vitest 5.

## Architecture decisions to record as ADRs / ASSUMPTIONS

- **Money in JS** is a branded integer `number` (`Rupiah`), guarded by `Number.isSafeInteger`; DB is `bigint` with Drizzle `mode: 'number'`. Max plausible sums (1M lines x Rp 500k = 5e11) are far below 2^53. Percentages `numeric(5,2)` handled as integer basis points inside domain code to avoid floats.
- **Ledger**: append only `stock_movements` + `stock_balances` projection updated in the same tx with `SELECT ... FOR UPDATE`. For multi line sales lock balance rows in **sorted (outlet_id, product_id) order** to prevent deadlocks. App DB role gets `SELECT, INSERT` only on `stock_movements`, `audit_log`; triggers raise on UPDATE/DELETE/TRUNCATE as defense in depth.
- **Roles**: `uriage_migrator` (owns schema, runs migrations), `uriage_app` (DML, least privilege), created by `docker/db/init/*` using Docker secrets. Local dev and Testcontainers use the same bootstrap SQL.
- **Receipt numbers**: `INSERT ... ON CONFLICT DO UPDATE SET last_seq = last_seq + 1 RETURNING` on `receipt_counters` inside the sale tx.
- **Idempotency**: unique `(created_by, client_uuid)`; on conflict return the stored order.
- **Server authoritative pricing**: the promo engine is a pure module in `src/domain/promo`, imported by both server and client; server compares totals and returns `409 PRICE_CHANGED` with new pricing.
- **Realtime**: one dedicated postgres.js `listen` connection fans out to SSE clients in-process (single app instance; document that scaling out needs the same LISTEN on each instance, which already works). Heartbeat comments every 15 s; Caddy `flush_interval -1`, no compression on `text/event-stream`.
- **Auth/CSRF**: opaque token, SHA-256 hashed in `sessions`, `httpOnly Secure SameSite=Lax`, strict Origin/Host check plus required custom header on all mutating API calls, enforced in one shared guard, not per route.
- **CSP with nonces** makes pages dynamic. Acceptable for an authenticated app. Only the login and offline shell are static candidates.
- **Phase 0 shell**: real auth lands in Phase 2, so Phase 0 renders the BA shell (`/ba`) and SPV shell (`/spv`) as static layouts with no data. The guard is added in Phase 2. Recorded in ASSUMPTIONS so it is not mistaken for finished auth.
- **Repo guard script** `scripts/check-rules.mjs`, part of `pnpm verify`: fails on em dash characters in any tracked file, on `geolocation` usage, on `dangerouslySetInnerHTML`, on `toFixed`/`parseFloat`/`Math.round` inside money modules, and on `UPDATE|DELETE` against `stock_movements`/`audit_log` in source. Cheap enforcement of the "never do" list.

## Phase 0: Foundation (first thing built after approval)

Order of work:
1. Preflight: enable pnpm, ask owner to start Docker Desktop, `git init`, `.gitignore`, `.editorconfig`, `.env.example`.
2. Scaffold by hand (not `create-next-app`, to control every file): `package.json` (exact pins, `packageManager`, scripts), `tsconfig.json` (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, path alias `@/`), `next.config.ts` (`output: 'standalone'`, `serverExternalPackages`, headers), `biome.json`.
3. Folder layout per section 15.1: `src/{domain,server,app,lib,styles,components}`, `tests/{unit,integration,e2e}`, `docker/`, `scripts/`, `data/`, `docs/`.
4. Design system: `src/styles/tokens.css` (thermal blue/teal on warm white, one warm accent, semantic colors, radius, spacing, type, elevation, light + dark + manual toggle), Tailwind 4 `@theme` mapping, self hosted Plus Jakarta Sans with tabular numerals, shadcn/ui base kit copied into `src/components/ui` (button, input, label, card, badge, sheet, dialog, tabs, skeleton, toast/sonner, select, switch), plus app primitives (`AppShell`, `BottomNav`, `SideNav`, `EmptyState`, `ErrorState`, `StatTile`). Wordmark text "Uriage Sales" and a token generated icon placeholder.
5. `src/lib/i18n/id.ts` dictionary (all shell strings), `src/lib/theme`, typed env config `src/server/config.ts` (Zod, fails fast from `instrumentation.ts` at server start, lazy during `next build`).
6. `pino` logger with request id (set in `proxy.ts`), `/api/health` (liveness) and `/api/ready` (DB ping now; migration currency check is added in Phase 1 when the migration table exists, noted in the report).
7. Docker dev: `docker/compose.dev.yml` (postgres:18, healthcheck, named volume) and `pnpm dev:up` = start db, wait healthy, run `next dev`. Also `pnpm dev:down`.
8. Vitest config with `unit` project (integration project wired but empty until Phase 1). Playwright config with `mobile` (Pixel 7) and `desktop` projects, one smoke test of both shells plus an axe check.
9. `pnpm verify` = `check-rules` + `biome check` + `tsc --noEmit` + unit tests + `next build`. Pre commit hook runs lint, typecheck, unit tests.
10. PWA groundwork spike: manifest + maskable icons + Serwist turbopack SW registering in a production standalone build. If the spike fails, decide fallback and record an ADR. Offline caching rules themselves come in the PWA phase.
11. Docs: `CLAUDE.md` (under 400 lines: summary, roles table, condensed section 4, architecture rules, commands, never do list, phase protocol), `docs/PLAN.md`, `ASSUMPTIONS.md`, `ARCHITECTURE.md`, `DESIGN.md`, `DEPENDENCIES.md` (justify every dependency), `ADR/0001-stack.md`, `README.md`.
12. Conventional commits, one logical change each. Phase report: what was built, how to verify, bundle sizes, known gaps, decisions. **Stop and wait for "lanjut".**

Done when: BA and SPV shells render on a phone viewport and desktop, `pnpm verify` passes, `pnpm dev:up` starts everything with one command, `/api/health` and `/api/ready` respond.

## Phase 1: Database and domain core (outline)

Full schema (section 6) in Drizzle + hand written SQL migrations (`btree_gist` exclusion constraint on `outlet_prices`, append only triggers, CHECK `qty_on_hand >= 0`, roles and grants, partial/composite indexes). `src/domain`: `money` (rounding half up, largest remainder), `dates` (Asia/Jakarta business date, week starts Monday, month bounds), ledger rules. `src/server`: ledger service, balance projection, receipt counter, `db:migrate|seed|reset|reconcile` scripts. Tests: domain units, fast-check ledger invariants (`qty_on_hand == SUM(qty_delta)`, never negative), real concurrent last unit race, trigger and privilege tests, migrations from empty. Needs Docker daemon running.

## Phase 2: Auth, users, outlets, products, active outlet (outline)

Sessions and login (argon2id, throttling, uniform errors, forced change, device list/revoke), policy layer, error model with stable codes, `/api/v1` conventions (Zod, cursor pagination, rate limits, request ids), CSRF guard, outlet sessions (lazy end by business day), master data CRUD, CSV importer with dry run (`data/products.sample.csv` with 31 SKUs, valid EAN-13), audit logging, OpenAPI generation, **authorization matrix test over every endpoint** (anonymous, sales, spv, cross BA isolation).

## Phase 3: Stock initialization and sales (outline)

Opening stock wizard and one time rule, price resolution (outlet override else base), promo engine for all 8 types with `docs/PROMO_ENGINE.md` worked examples, property tests (no negative totals, allocations sum exactly, determinism), sell API with idempotency and `PRICE_CHANGED`, BA Jual/Stok/Riwayat screens, void within window, success and undo UX, `gift_out` handling.

## Phase 4: Requests and approvals (outline)

Restock, adjustment, void, return requests, spv approvals inbox (edit quantity, reject with reason), "Terima barang", direct spv stock entry, in app notifications, ledger stays reconciled after every flow.

## Phase 5: Targets and BA home

Target models and the spv bulk edit grid (copy from previous month, "target belum diisi" empty state), achievement (net of discounts, minus approved returns, Asia/Jakarta month) and pace metrics (`on_track` / `watch` / `behind`) as pure domain code, BA home with revenue and quantity rings, pace messaging and per SKU target highlights, WhatsApp daily summary (`wa.me`, no server integration). *Done when:* attainment numbers match an independent SQL check on seeded data, including returns and month boundaries. This needs the 60 day seeded history (see "Seed schedule").

## Phase 6: SPV dashboard and analytics

Dashboard, analytics tabs (outlet, BA, SKU, promo, hour by weekday heatmap), stock matrix, restock suggestions, anomaly flags (3.3), sales browser (void, backdated correction), promo manager with builder, simulator and performance, exports (XLSX streamed, CSV, audited, rate limited), print friendly monthly summary, `pnpm db:seed:load` (1M lines) and `docs/PERFORMANCE.md` with `EXPLAIN (ANALYZE, BUFFERS)` for the top queries. Charts use a palette validated with the dataviz skill. *Done when:* every definition in 4.10 is verified against SQL, exports open correctly, and dashboard queries meet the budget on the load dataset. The dashboard uses polling here; live SSE comes in Phase 7.

## Phase 7: Realtime, PWA, offline, push

SSE over `LISTEN/NOTIFY` with polling fallback and heartbeat, install UX and the "Update tersedia, muat ulang" prompt, runtime caching of reference data (scoped, cleared on sign out), Dexie offline outbox with the "Menunggu sinyal" and "Perlu dicek" states and conflict handling, barcode scanning (`BarcodeDetector`, lazy zxing fallback), Web Push with VAPID and quiet hours, `/api/metrics`. The service worker foundation, manifest and icons already exist from Phase 0 (ADR 0002). *Done when:* the offline, flaky network and duplicate send Playwright tests pass and a BA sale appears live on the spv dashboard.

## Phase 8: Hardening, deployment, handover

Review against section 10, full Docker Compose stack (app, db, one shot migrate, Caddy, nightly backup with 14 daily and 8 weekly retention) with backup and restore tested, Docker secrets, `Makefile`, runbooks, HTTPS and reachability option **chosen with the owner** (public IP and Let's Encrypt, Cloudflare Tunnel, or VPN), Lighthouse and API budget report, accessibility pass, seed polish, Indonesian user guides with Playwright screenshots, digest pinned images, `docs/DEPLOY.md`, `docs/HANDOVER.md`, release checklist. *Done when:* a fresh machine goes from `git clone` to a running HTTPS instance using only `docs/DEPLOY.md`, a backup restores into a clean database, and the Definition of Done (section 17) is satisfied.

## Seed schedule

The seed must use the same services as the app (so the ledger stays consistent), so it grows with the features instead of arriving at the end:

| Phase | `pnpm db:seed` gains |
|---|---|
| 1 | Test factories only (no CLI seed yet) |
| 2 | Settings, 2 spv and 10 BA users, 8 outlets (2 not initialized), 31 products, `data/products.sample.csv` |
| 3 | Opening stock, outlet price overrides, one active promotion of each type plus a paused and an expired one |
| 4 | Pending requests of each type, restocks received over time, notifications |
| 5 | 60 days of sales with BA rotation, voids, returns, adjustments; targets for current and previous month; automatic reconcile at the end |
| 6 | `pnpm db:seed:load` (1M lines) |
| 8 | Polish, `is_demo_data` banner check |

## Definition of Done and edge cases

Section 17 of `docs/SPEC.md` is the project-level checklist; the items that can be enforced early already are (em dash, geolocation and external host scans in `pnpm check:rules`; every e2e test fails on an external network request). Section 18 is tracked item by item in `docs/EDGE_CASES.md`, each with an owner phase and either a test or a documented decision.

## Phase report format

Every phase ends with exactly the seven section report from section 19 (Hasil, Cara verifikasi, Bukti, Keputusan dan asumsi baru, Risiko dan kekurangan, Pertanyaan untuk owner, Berikutnya) and then stops. The longer working notes live in `docs/reports/phase-N.md`.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| Serwist + Turbopack + `standalone` unproven | Spike in Phase 0, fallback to webpack build, ADR |
| Library majors newer than my knowledge (Next 16, Zod 4, Vitest 5, TS 7) | Read current docs/types before first use; exact pins; TS held at 6.0.3 |
| Drizzle cannot express exclusion constraints, triggers, grants | Hand written SQL migrations via `drizzle-kit generate --custom`, covered by integration tests |
| Docker daemon not running locally | Ask owner at Phase 0 step 1 and again before Phase 1 |
| Deadlocks on multi line sales | Sorted lock order, covered by a concurrency test |
| Promo engine ambiguity | Algorithm in section 4.5 implemented verbatim, worked examples in docs, property tests, conflict warning |
| ~~Prompt truncation hides requirements for Phases 5 to 8~~ | Resolved: full text received, saved as `docs/SPEC.md` |
| JavaScript budget (200 KB gzip, Sell route) is tight: shell alone is 176 KB | Measure with `pnpm perf:bundle` every phase; reclaim options in ASSUMPTIONS A22 |
| Scope is very large | Strict phase gating; each phase must pass `pnpm verify` before the report |

## Verification (per phase and overall)

- `pnpm verify` green (rules guard, Biome, `tsc --noEmit`, unit, integration from Phase 1, production build).
- Phase 0: open `http://localhost:3000/ba` at 390 px and `/spv` at 1440 px, check `/api/health`, `/api/ready`, run Playwright smoke + axe, confirm SW registration in a production standalone run.
- Phase 1+: `pnpm db:reset && pnpm db:migrate` from empty, `pnpm db:reconcile` reports zero drift, race test and property tests pass.
- Each phase report lists bundle sizes and any budget numbers from section 11 that apply yet.
