# CLAUDE.md: Tractivity (Regenesis Retail Productivity Tracker), BA productivity PWA

The product name seen by users is **Tractivity**, subtitle **Regenesis Retail Productivity Tracker**
(D95, written once in `src/lib/brand.ts`; `pnpm check:rules` rejects the old names). Internal names stay as they were (database `uriage`, roles `tractivity_app` and `tractivity_migrator`,
Compose services, header `X-Requested-With: tractivity`, package name, cookie prefix): changing them
breaks installs and helps nobody.

Read this first. It survives context resets. The owner's full prompt is saved verbatim in
`docs/SPEC.md` (version 2, which replaced the old sales and stock spec). If code, UI or tests
disagree with **Business rules** here or in the spec, the spec wins. Decisions made where the spec
was silent are in `docs/DECISIONS.md`; progress is in `docs/PROGRESS.md`.

## 1. Product

Self hosted Progressive Web App that **measures the productivity of Uriage Brand Ambassadors
(BA)** working at Guardian outlets in Indonesia, against targets set by Managers. It is NOT a
POS, NOT order entry, NOT stock management. There is no money anywhere: no prices on
transactions, discounts, promotions, invoices, restock, returns, approvals, GPS or leads (and no push, except the opt in notifications of D147).

About 13 users: 2 to 3 Manager, 1 SPV, 10 BA, and one Superadmin (the administrator). 31 SKUs seeded from `uriage_products_seed.csv`
(RRP is reference only). One BA belongs to exactly one region; a region has several outlets; on
a given day a BA works at one outlet and no outlet has two BAs. BAs use company Android tablets
(Chrome, unknown version: avoid very new browser APIs). Server on premise in Docker, reached over
HTTPS (Cloudflare Tunnel, Caddy alternative).

## 2. Roles (enforced on the server in every endpoint)

| Capability | MANAGER | SPV | BA |
|---|---|---|---|
| Dashboards (all BAs, outlets, regions) | yes | yes | no |
| Own performance | n/a | n/a | yes |
| KPIs and targets | create, change, deactivate | no | no |
| Accounts | all | BA accounts only | no |
| Master data (regions, outlets, products) | yes | no | no |
| Guardian report import and reconciliation | yes | view results | no |
| Mark non working days | yes | no | no |
| Correct sales or stock of a BA | yes, with reason, audited | no | own, current day only |
| Open and close day (stock counts), record sales | no | no | yes |
| System settings | yes | no | no |

The **SUPERADMIN** (D125) can do everything a MANAGER can (every Manager route lists both roles; `isManagerRole`
in `src/domain/enums.ts`) plus the system pages (`/dasbor/sistem`, `/api/v1/system/*`) and setting any user's password.
A Manager never sees or changes a Superadmin account. New in Revision 4 and open to staff (MANAGER, SPV, SUPERADMIN):
live store stock, scorecards (fill and read), classification results, the activity feed. Manager only: scorecard
questions and the classification builder (variables, classes, rules, manual values). BA: shift choice when opening the
day, and the two free text Data Traffic notes.

SPV can never create or change a Manager or SPV account, nor promote anyone. A "no" cell must be
a 403 at the API; `tests/integration/authorization-matrix.test.ts` proves it for every route.

## 3. Domain rules (short; details in the spec and DECISIONS)

- **Shift** = one BA, one outlet, one business date (Asia/Jakarta). Unique `(ba_id, business_date)`
  and `(outlet_id, business_date)`. Opening a shift records the opening stock count (`BUKA`) of all
  active SKUs; closing records the closing count (`TUTUP`) and ends the day.
- **Sale** = one customer, several items (`sale_items`, qty 1..50). Server time is authoritative.
  Idempotent by `client_uuid`. Sales and items are never updated or deleted; only `void_*` fields
  change. A Manager correction is a void plus a replacement sale (`corrected_from`).
- **KPI engine** (`src/domain/kpi`): pure functions. Metrics `unit_terjual`,
  `unit_terjual_per_sku`, `jumlah_transaksi`, `unit_per_transaksi`, `hari_aktif`. Periods daily,
  weekly (Mon..Sun), monthly, range. Scope priority BA+outlet, BA, outlet, all. Versioned with
  `valid_from`/`valid_to`; the version in force is the one on `min(period end, today)`.
  Score = sum(weight x min(attainment, cap)) / sum(weight). Status colours use settings.
- **Anomalies** (`src/domain/anomaly`): flags for viewing only, never penalties.
- **Guardian reconciliation**: claimed vs report quantity per outlet x SKU x month,
  `verified = min`, statuses `SESUAI|MELEBIHI|TIDAK_ADA_DI_LAPORAN`. It limits claims, it does not
  prove them (say so in the UI).
- **Time**: store `timestamptz` (UTC); business day, week (Monday start) and month are
  Asia/Jakarta. Never use the device clock for business dates on the server.
- `audit_log` is append only (no UPDATE/DELETE for the app role, trigger enforced). Every change,
  void, KPI/target change, account change, import and failed login is audited.

## 4. Architecture rules

- One Next.js app (App Router, `output: 'standalone'`) in one repo.
- Layers inside `src/`:
  - `domain/`: pure business logic. No framework imports, no I/O. Unit tested.
  - `server/`: services (use cases) owning transactions, repositories, policies.
  - `app/api/v1/`: thin route handlers wrapped by `route()` (auth, CSRF, rate limit, Zod, error
    mapping). **No business logic here.** Each route declares `roles`.
  - `app/ba/` (BA) and `app/dasbor/` (Manager and SPV): URL prefixes, not route groups.
  - `lib/`, `components/`, `styles/`.
- Every write goes through a service inside a DB transaction and writes an audit record.
- Typed errors with stable codes and Indonesian messages from `src/lib/i18n/id.ts`.
- All user visible text is Indonesian, from `src/lib/i18n/id.ts`. BA screens say "kamu".
  Code, comments and commits are English.
- Raw SQL on the shared postgres.js client cannot take Date or object parameters (Drizzle replaces
  its serializers): pass ISO text with a cast, or use Drizzle.
- Two themes only, light by default (D96); brand green `#17A57F` (D97): text ON the green is
  `--primary-foreground`, green text on a surface is `--primary-text` (white on the green fails AA).
- Type and controls (D106 to D113, D131): Poppins for titles, labels and controls, Quicksand for text, Montserrat digits for
  tabular numerals, all from `public/fonts` (no CDN). Never a browser `<select>` or date input (`check:rules`
  enforces it): use `Dropdown` and `DateField`. Every page title is `PageHeader`, every titled card `Section` or
  `Panel` (a real heading inside the card, never a `legend` on its edge), tables are `SortableTable` (20 rows a
  page), loading is a shaped skeleton (`components/states/skeletons.tsx`) and a `Button loading`. The dashboard has
  no top bar on a laptop: the theme switch and "Cari halaman" (Ctrl K) sit under the logo in the sidebar.
- The name "Tractivity" and the phoenix mark are `#17a57f` on both themes (`--brand-wordmark`); the scrollbar is green and
  scrolling is smooth (D131). Failure pages carry `ContactAdmin` (WhatsApp link, `ADMIN_CONTACT` in `src/lib/brand.ts`, D132).
  A table row menu is not modal (`Menu`), and search boxes use `useDebouncedValue` (D133).
- Strict CSP with a per request nonce (`src/proxy.ts`). Client components must not receive
  functions or components as props from server components (resolve icons by key).
- UI: touch targets at least 48px, tabular numerals for numbers, light and dark theme from
  `src/styles/tokens.css` only, WCAG AA, every list has loading, empty and error states.

## 5. Stack (exact pins live in package.json)

Node 24, pnpm 12, TypeScript 6.0 (not 7), Next.js 16 (Turbopack, `proxy.ts`), React 19,
PostgreSQL 18, Drizzle ORM 0.45 + drizzle-kit, postgres.js, Zod 4, Tailwind 4 + Radix,
Recharts (dashboard only, lazy), Serwist (`@serwist/turbopack`), `@node-rs/argon2`, pino, exceljs,
Biome, Vitest 5, Playwright, fast-check, Testcontainers. Next.js docs are bundled at
`node_modules/next/dist/docs`; read the relevant page before using a Next API. Do not rely on
memory for any library API or version.

## 6. Commands

| Command | What it does |
|---|---|
| `pnpm dev:up` / `pnpm dev:down` | Start dev PostgreSQL (Docker) and `next dev` / stop the dev database |
| `pnpm verify` | check:rules + Biome + `tsc --noEmit` + unit + integration tests (Docker) + production build |
| `pnpm verify:e2e` | Build, then Playwright (phone and desktop) against the standalone server and its own database `tractivity_e2e` (rebuilt each run on the dev PostgreSQL, which must be up) |
| `pnpm test:unit` / `pnpm test:integration` / `pnpm test:e2e` | The three test layers |
| `pnpm check:rules` | Scan for the never do list (`scripts/check-rules.ts`) |
| `pnpm db:generate` | Generate the next migration from schema changes (hand written SQL: `--custom`) |
| `pnpm db:migrate` / `pnpm db:reset` | Apply migrations (migrator role) / rebuild the local database |
| `pnpm db:seed` | Load the 31 SKUs and default settings (idempotent) |
| `pnpm seed:dummy` / `pnpm purge:dummy` | Load or remove demo users, outlets and 90 days of history (`is_dummy`) |
| `pnpm manager:create` | First Manager account (server CLI) |
| `pnpm master:names` | Sets our (Regenesis) names for stores and products from CSV files, plan by default (D149) |
| `pnpm pilot:init -- --master "<file>.xlsx" [--apply] [--credentials-out secrets/akun-pilot.csv]` | Load the REAL pilot data (31 SKUs, regions, outlets, BA accounts, Manager and SPV); check only without `--apply`; refuses a database with demo data (D116) |
| `pnpm pilot:update [-- --apply] [--promote <username>]` | Bring a pilot database to Revision 4: rename the SPV placeholder, add BA Sekti, Manager Dominico Adityo, the Superadmin and the test accounts (flagged demo data); dry run without `--apply` (D134) |
| `pnpm seed:qa` | Six demo work days, a stock visit pair and three scorecards in the test stores for QA (demo data, idempotent) |
| `pnpm quality` / `pnpm format:check` | check:rules + lint + types + unit tests / formatting check |
| `pnpm anomalies:run` | Recompute anomaly flags now |
| `pnpm docs:openapi` | Regenerate `docs/openapi.json` |
| `pnpm load:prepare` | Throwaway database `tractivity_load` with a year of demo data and ready sessions (load tests, scanners; see `docs/TESTING.md`) |
| `pnpm security:audit\|gitleaks\|semgrep\|trivy\|zap\|schemathesis` | Local security scans (Docker); results in `docs/reports/`, summary `docs/reports/SECURITY_REPORT.md` |
| `pnpm tools:shots` / `pnpm tools:perf` | Screenshots and speed numbers (not pass/fail), `docs/revisi-1/` |
| `docker compose --env-file .env -f docker/compose.yml up -d --build` | The production stack (see `docs/DEPLOY.md`); ops scripts in `docker/ops` (backup, restore, restore test, update) |

A pre commit hook runs lint, typecheck and unit tests. Never skip it.
On this Windows machine `pnpm` may resolve to a binary that policy blocks: put a shim named `pnpm` and `pnpm.cmd` (both run `corepack pnpm %*`) first on PATH, for the hook too; nested scripts such as `verify:e2e` call `pnpm` inside.
On Windows, Git Bash rewrites arguments that start with `/`; use `MSYS_NO_PATHCONV=1`.

## 7. Never do

- Build anything from the "not built" list in the spec (orders, prices, promotions, stock
  management, restock, returns, approvals, GPS, leads, push, barcode scanning UI).
  which have no price, order or approval, and opt in Web Push notifications (D147: the person agrees in the browser,
  the server sends only reminders and pointers to existing screens, never data).
  which have no price, order or approval.
- Update or delete `audit_log` rows, or delete sales or sale items (void instead).
- Trust the client: the server validates and decides business date, shift and permissions.
- Business logic in route handlers, or authorization only in the UI.
- Em dash characters in any file (use commas, colons or parentheses).
- Geolocation, camera, contacts or device identifiers beyond the session record (the push subscription a person
  chooses to give is the one exception, D147).
- External SaaS, CDNs, Google Fonts, analytics or telemetry (Next telemetry is disabled).
- `dangerouslySetInnerHTML` without a reviewed sanitizer.
- Caching authenticated pages or API responses in the service worker. The one exception is the DA offline shell (D155): six DA documents that are identical for every person and contain nothing about who is signed in, kept in one cache, emptied on sign out.
- Add an entry to `minimumReleaseAgeExclude` or enable install scripts without a recorded reason
  in `pnpm-workspace.yaml`. If a pin is too new, pin the previous release.
- Read the client address anywhere but `src/server/security/client-ip.ts` (`TRUSTED_PROXY`; `pnpm check:rules` enforces it).
- Set `RATE_LIMIT_FACTOR` on a real server (it exists only to attack a throwaway test server).
- Commit secrets, `.env`, real data or build output.
- Create, change or seed an account as part of an update, migration, startup job or data import. Account scripts stay a
  separate step that a person runs by hand, and only when the owner asks (owner's rule, 11 December 2026).

`pnpm check:rules` enforces the mechanical items above.

## 8. Working protocol

The owner asked for all stages (spec section 11, stages 0 to 6) to be done autonomously in one
go, reviewing only at the end. At the end of each stage: typecheck, lint and tests green, one
paragraph in `docs/PROGRESS.md`, conventional commits (one logical change each). Ambiguity that is
not blocking: pick the most conservative and simplest option and record it in `docs/DECISIONS.md`
(decision, reason, how to change).

Current status: stages 0 to 6 are done. Revision 1 (decisions D68 to D94, report
`docs/REPORT_REVISI_1.md`) added the claymorphism design, dialogs and toasts, responsive pages, real use 2FA (removed again in Revision 8, D151), and
a test, security and resilience round. Revision 2 ("Tractivity", decisions D95 to D104, report
`docs/REPORT_REVISI_2.md`) is the preparation for the pilot test: new name and logo, green brand, light default,
customer capture on sales, Data Traffic, SPV stock visits, full Manager export; see `docs/PROGRESS.md`.
Revision 3 (decisions D105 to D119, report `docs/REPORT_REVISI_3.md`) readies the pilot with REAL data: internal
names standardized to tractivity, Fredoka and Quicksand, one colour system, new dropdown and date picker, 20 row
pagination, skeletons and a top progress bar, no dashboard header on a laptop, redesigned charts, `pilot:init`
(real users, 73 outlets, 31 SKUs, no sales), a standard report format, a help page and a command menu. What is
finished, decided, limited and left to do is in `docs/REPORT_MVP.md`; per stage notes in
`docs/PROGRESS.md`. Lessons worth remembering: layout and accessibility bugs only showed up in the
end to end layer (`tests/e2e/layout.spec.ts`, `a11y.spec.ts`), and the restore script's step order
matters for the append only privileges (D62), so test any change to `docker/ops` on a real stack.

Revision 4 (decisions D125 to D136, report `docs/REPORT_REVISI_4.md`) is the second round before the pilot: the
Superadmin role, live store stock with transfer hints, store scorecards with photos, the store classification builder,
an activity feed, the BA work shift and two new Data Traffic notes, Poppins and the GSM polish, failure pages with the
administrator's WhatsApp, the data update scripts (`pilot:update`, `seed:qa`), and the repository standards (README,
CONTRIBUTING, SECURITY, CHANGELOG, CI). Lessons: a route handler that builds the service input field by field silently
drops a new field (the shift was lost until the end to end test caught it), so new fields need an end to end check;
and a modal Radix menu locks the page scroll, which moves a table sideways by the scrollbar width.

Revision 5 (decisions D137 to D141, report `docs/REPORT_REVISI_5.md`): the owner's review corrections (table cells that
overlapped, scorecard numbering from 1, no native dark lists, white radio marks, tables that scroll inside their wrapper, the
Uriage figure first on the BA traffic screen), `seed:pilot` and `seed:production` (the two seeds), deliveries and transfers of
stock, the visit plan with alerts, the scorecard trend, competitor tags, four new exports, and backup download. Lesson: a
`display: grid` span with `whitespace-nowrap` inside a table cell is measured wrongly by the table (the cell is narrower than its
text); give such content `w-max`.

Revision 6 (decisions D142 to D145, report `docs/REPORT_REVISI_6.md`): the read only Wawasan (insights) page and
`/api/v1/insights` for staff, a scorecard score panel on the overview, and a responsive pass for all four roles (collision
detector at 12 sizes in `fit.spec.ts`, `responsive.spec.ts` for dialogs and touch targets). Alerts stay in the app only and
maintenance mode stays on the server. Lesson: a stat value in a narrow card overflowed (the card is measured, not the
text), and tabs, segmented buttons and pager buttons were 36 to 40 px; give controls `min-h-11` and let big numbers wrap.

Revision 7 (decisions D146 to D148, report `docs/REPORT_REVISI_7.md`): the light theme now refuses a browser that darkens web
pages by itself (`color-scheme: only light`, proved in `tests/e2e/forced-dark.spec.ts`), opt in Web Push notifications (tables
`push_subscriptions`, `notification_prefs`, `notification_log`; `src/server/services/notifications.ts`, a job every minute, VAPID keys
from `pnpm push:keys` or `docker/ops/push-keys.sh`, service worker handlers in `src/app/sw.ts`), and polish (lint, `uuid` override,
`docs/PERINTAH.md`). Lessons: `color-scheme: light` only means "supports light", use `only light`; the Chromium switch that forces
dark in tests is `--blink-settings=forceDarkModeEnabled=true`; headless Chromium never grants notification permission, so the
display of a notification is a QA check on a real device.

Revision 8 (decisions D149 to D165, report `docs/REPORT_REVISI_8.md`, progress `docs/launch/PROGRESS_REVISI_8.md`) is the production
launch round: our (Regenesis) names next to the Guardian names (`guardian_name`), the field role is called DA (Derma Advisor) in everything a person
reads (the code keeps `BA`), no 2FA but passkeys and real session limits, the DA app opens and records sales offline (the one service worker exception,
D155), the Guardian import says what it looked for, manual store classes and a dry run for rules, the holiday scheme (`docs/launch/SKEMA_HARI_LIBUR.md`),
the aisle question and "not available" instead of zero for history, the SPV export, truthful push status (`docs/runbooks/PUSH_NOTIFICATIONS.md`),
readable tables (`tests/e2e/tables.spec.ts`), username change by the Superadmin, `pnpm launch:accounts`, and the launch runbooks in `docs/runbooks/`.
Lessons: a database column that was never asked (the aisle count) must be read as missing, not zero, in every place that sums it; a restart does not
re-read `.env` (use `up -d`); and a script that runs on the real server must stop on any ambiguity before it changes anything.

Revision 9 (decisions D167 to D170, runbook `docs/runbooks/REVISION_9_UPDATE.md`, progress `docs/launch/PROGRESS_REVISI_9.md`): a DA works at
stores assigned one by one in any regions (`ba_outlets`, "Atur toko kerja" on the Pengguna page, `pnpm assign:stores`; without an assignment the
main region still applies), the monthly DA sales report imports as history (`pnpm history:sales`, October 2026: 41 days, 65 units), the Help page is a
guide per feature with steps, columns and formulas, and the build fails if real data or secrets reach `.next/standalone` (`scripts/check-standalone.mjs`).
Lessons: a file read by a path the tracer cannot resolve (an env folder, `process.cwd()` plus a variable) copies the whole project into the standalone
output, so exclude it and check the output; and writing help against the code finds stale screen text (the Stok realtime note was wrong since Revision 5).

Releases (D171): Semantic Versioning, annotated tags `vX.Y.Z` on `main`, notes in `docs/releases/vX.Y.Z.md`, GitHub Release made by
`.github/workflows/release.yml`; every user visible change goes under `## [Belum dirilis]` in `CHANGELOG.md`; steps in `docs/RELEASING.md`.
The repository is private and proprietary (`LICENSE`). Never move or delete a pushed tag.

Revision 10 (decisions D172 to D176, runbook `docs/runbooks/REVISION_10_UPDATE.md`, release 1.1.0): rupiah value = quantity x list price of the
business date (`product_prices`, written by a trigger on `products`; `priceOnSaleDay`), KPI metric `nominal_transaksi`; the event and promo calendar
(analysis only, DA only own work stores; the words promotion and discount are allowed only in its files); one DA analysis for DA and staff
(`/performance/analytics`, `/analytics/da/{id}`); four new export kinds; Shopee (D176) on hold until Guardian agrees. This replaces "no money
anywhere" and "no promotions" of section 1 for these purposes only.
Lessons: every test file shares one catalog, so tests add products inactive (a count list has at most 500 lines); a test that uses an old scratch
schema must migrate to latest before running current services. Version 1.1.1 (D177) is the owner's layout correction: the calendar is
the whole page with popups, and Capaian is a one column disclosure list. Version 1.3.0 (D179) adds `history:sales --late-entry`
for sales after the launch that were never recorded: it only inserts (runbook `docs/runbooks/DECEMBER_SALES_IMPORT.md`).
Version 1.4.0 (D180): with `--file-prices` an imported sale line keeps the file's price per unit (`sale_items.unit_price_idr`, read
through `src/server/db/price.ts`); the list price is unchanged and no request can set it.

