# CLAUDE.md: Uriage x Guardian Sales and Stock PWA

Read this first. It survives context resets. If code, UI or tests disagree with the
**Business rules** section, that section wins. The owner's full master prompt is saved verbatim
in `docs/SPEC.md` (data model, seed, tests, deployment, Definition of Done, edge cases): open it
before starting any phase.

## 1. Product

Self hosted Progressive Web App for the Uriage sales team of PT Regenesis Indonesia, working at
Uriage counters inside Guardian retail outlets in Indonesia. About 12 users: 10 Beauty Advisors
(BA, role `sales`) and 2 supervisors (`spv`, who are also the administrators).

- 31 SKUs. Every outlet starts with **6 units per SKU** as opening stock.
- A BA records each consumer sale (sell-out) at the counter. Payment happens at the Guardian
  cashier. The app handles no payment, no invoices and no end customer data.
- **Stock belongs to the OUTLET, not to the BA.** A BA can work at different outlets on different
  days. Targets belong to the BA. Never mix the two views.
- Server is on premise, in Docker, reached over HTTPS from Android phones. No third party SaaS.
- All data now is dummy, but everything is built for real use: going live is data import only.

## 2. Roles

| Capability | sales (BA) | spv |
|---|---|---|
| Log in, change own password | yes | yes |
| Choose or switch own active outlet | yes | n/a |
| Record sale at own active outlet | yes | no (backdated correction sale only) |
| See stock | own active outlet | all outlets |
| Initialize opening stock of an outlet (once) | yes, if not initialized | yes |
| See sales history and target progress | own | all BAs |
| Discounts | automatic promotions only, never manual | defines promotions |
| Void a sale | own, within window | any |
| Request restock, adjustment, late void, return | yes | create and approve |
| Approve or reject requests | no | yes |
| Master data, prices, promos, targets, users | no | yes |
| Dashboards, analytics, exports | own summary | full |
| Audit log | no | read only |

Authorization is enforced on the **server** in every endpoint and in the data layer. Hiding a
button is never a security measure.

## 3. Business rules (authoritative)

### Money and rounding
- Money is **integer rupiah**: `bigint` in the database, a branded safe integer in JS. No floats,
  no decimals, anywhere.
- Percentages are `numeric(5,2)` in the database and integer basis points in domain code.
  Percent discount on a line = `round_half_up(line_subtotal * pct / 100)` to a whole rupiah.
- Basket discounts are allocated across lines by the **largest remainder method**, so the line
  allocations sum exactly to the basket discount. Store the per line allocation.
- A discount never exceeds the line subtotal. Line and grand totals are never negative.
- Display with `Intl.NumberFormat('id-ID')` as `Rp 1.250.000`.

### Stock ledger
- `stock_movements` is an **append only ledger**. Rows are never updated or deleted. Corrections
  are new rows. Types: `opening`, `sale`, `void_sale`, `return_in`, `restock_in`, `adjustment`,
  `gift_out`. `qty_delta` is a non zero signed integer.
- `stock_balances(outlet_id, product_id, qty_on_hand)` is a projection updated in the SAME
  transaction as the movement, with `SELECT ... FOR UPDATE` on the balance row. For several
  lines, lock rows in sorted `(outlet_id, product_id)` order to avoid deadlocks.
- `qty_on_hand >= 0` is a database CHECK and a service check with an Indonesian error
  ("Stok tidak cukup: tersisa 2").
- **Invariant:** for every outlet and product, `qty_on_hand == SUM(qty_delta)`. `pnpm db:reconcile`
  reports drift. Two BAs selling the last unit: exactly one succeeds.
- The app DB role has no UPDATE or DELETE on `stock_movements` and `audit_log`; triggers also
  raise on any attempt.

### Opening stock
- Default 6 per SKU per outlet (setting `default_opening_qty`).
- One time per outlet (`outlets.stock_initialized_at`). Writes one `opening` movement per SKU;
  a counted zero is recorded in the initialization record with no zero delta movement.
- After that the wizard is locked; changes go through adjustments. A SKU added later starts at 0
  with a one time "initialize this SKU" prompt per outlet and SKU.

### Sales
- A sale has lines and is **immutable** except the status change to `voided` (with reason).
- Only `active` products can be added to a cart. Deactivated products stay in history.
- Price per line, resolved at server time: active outlet price override (effective range), else
  product base price.
- **The server is authoritative.** The client sends `client_uuid`, `outlet_id` and lines
  (`product_id`, `qty`) plus its own totals. The server re-prices and re-applies promotions. If
  the totals differ, respond `409 PRICE_CHANGED` with the new pricing; never silently save a
  different total.
- **Idempotency:** `(created_by, client_uuid)` is unique. A retry returns the original result and
  never creates a second sale or movement.
- Each line stores snapshots: SKU code, product name, unit price, applied promotions (JSON),
  subtotal, discount, total.
- Receipt number `{OUTLET_CODE}-{YYMMDD}-{NNNN}`, a per outlet per business day sequence from a
  counter table updated in the same transaction. Unique. Gaps are fine, duplicates are not.
- `business_date` (Asia/Jakarta) is stored on every sale. `created_at` is server time and
  authoritative. `occurred_at` is the device time (for offline sales), accepted only within
  `[now - 48h, now]` for a BA. spv may create a **backdated correction sale** with any past date
  and a mandatory reason; it is flagged `is_backdated` and audited.
- Promotion gifts create `gift_out` movements and lines priced 0.
- A BA may only create sales for their current active outlet.

### Promotion engine
Pure, deterministic TypeScript in `src/domain/promo`: no I/O, identical on server (authoritative)
and client (preview). Types: `PERCENT_OFF`, `AMOUNT_OFF_PER_UNIT`, `FIXED_UNIT_PRICE`,
`TIERED_QTY`, `BUY_X_GET_Y`, `BUNDLE_PRICE`, `BASKET_PERCENT`, `BASKET_AMOUNT`,
`GIFT_WITH_PURCHASE`. Every promotion has status (`draft|active|paused|expired`), start and end
(Asia/Jakarta), days of week, outlets, eligible SKUs, priority (lower first), stacking mode
(`EXCLUSIVE|STACKABLE`) and optional max total uses.

Resolution order, implemented exactly:
1. Keep promotions active for this outlet and time.
2. `BUY_X_GET_Y` and `BUNDLE_PRICE` claim specific units first, in priority order. Claimed units
   are not eligible for other line level promotions.
3. For each line's remaining units: pick the applicable `EXCLUSIVE` line promotion with the
   **largest discount** (tie: lower priority number, then older), then apply applicable
   `STACKABLE` line promotions in priority order on the remaining price.
4. Subtotal after line discounts. Apply at most one `EXCLUSIVE` basket promotion (largest wins)
   plus any `STACKABLE` ones in priority order.
5. Apply `GIFT_WITH_PURCHASE` last, checking gift stock; if out of stock, skip and report
   `skipped_reason`.
6. Enforce caps and the no negative rule; allocate basket discounts by largest remainder.
7. Output per line promotions with amounts, basket promotions, gifts, totals and an Indonesian
   explanation list shown in the cart.

### Void and return
- **Void** (whole sale): BA within `void_window_minutes` (default 30) and the same business day,
  with a reason. After the window the BA files a void request. spv may void any sale with a
  reason. A void writes `void_sale` movements reversing the sale (including gifts) and sets
  `voided_at`, `voided_by`, `void_reason`. Voided sales are excluded from revenue and targets.
- **Return**: a request linked to original lines (qty at most sold minus already returned).
  `resalable` posts `return_in`; `damaged` posts no stock movement but still reduces revenue.
  Refund per unit is the net price actually paid (line total / qty, exact remainder handling).
  Returns reduce net revenue and target achievement in the month the return is approved.

### Requests
- **Restock** by BA: SKUs, quantities, note. spv approves (may edit quantities) or rejects with
  a reason. After approval the BA taps "Terima barang" and confirms received quantities (may
  differ), which posts `restock_in`. Differences are visible to spv.
- **Adjustment** by BA: SKU, counted quantity, reason (`rusak`, `kedaluwarsa`, `hilang`,
  `salah hitung`, `lainnya`) and note. The delta is computed against the balance at approval time.
- **spv direct entry** posts restock or adjustment immediately, with a reason.
- Every status change is audited and notifies the other party.

### Targets
- Monthly target per BA: `revenue_target` (rupiah) and `qty_target`; optional per SKU targets.
- Achievement = net revenue after discounts of non voided sales by that BA in the Asia/Jakarta
  calendar month, minus approved returns. Also show gross.
- Pace: elapsed fraction, linear projection, required daily run rate. Status `on_track`
  (projected >= 100%), `watch` (80 to 100), `behind` (below 80).

### Active outlet
`outlet_sessions(user_id, outlet_id, started_at, ended_at)`. Choosing an outlet ends the previous
open session. A session from a previous business day counts as ended (lazy rule, no cron). spv
sees each BA's outlet, since when, and last activity. No GPS, geofence or check in.

### Analytics definitions
- Net revenue = line totals of non voided sales minus approved return refunds.
- Units sold = qty of non voided sale lines minus returned resalable units (gifts separate).
- Average basket = net revenue of sales / number of non voided sales.
- Discount ratio = total discount / gross pre discount subtotal.
- Sell-through = units sold / (units sold + units on hand at period end).
- Days of cover = on hand / average daily units sold over the last 14 business days.
- Restock suggestion: days of cover below 3 or on hand at or below `low_stock_threshold` (2);
  suggest quantity to reach 10 days of cover, minimum 1.

### Time
Store `timestamptz` (UTC). Business day, week and month boundaries are Asia/Jakarta. Week starts
Monday. Test month ends (23:59:59 and 00:00:01 Jakarta, and across the UTC date boundary).

## 4. Architecture rules

- One Next.js app (App Router, `output: 'standalone'`, long lived Node server) in one repo.
- Layers inside `src/`:
  - `domain/`: pure business logic (promo, targets, ledger rules, rounding, analytics). No
    framework imports, no I/O. Near 100% unit tested.
  - `server/`: services (use cases) owning transactions, repositories, policies, SSE hub, push.
  - `app/api/v1/`: thin route handlers: authenticate, authorize, validate with Zod, call a
    service, map errors. **No business logic here.**
  - `app/ba/` and `app/spv/`: UI per role. URL prefixes, not route groups.
  - `lib/`, `components/`, `styles/`.
- Every write goes through a service inside a DB transaction and writes an audit record.
- Typed errors with stable codes (`STOCK_INSUFFICIENT`, `PRICE_CHANGED`, `OUTLET_NOT_ACTIVE`,
  `FORBIDDEN`, ...) and Indonesian messages mapped on the client.
- All user visible text is Indonesian, from `src/lib/i18n/id.ts`. BA screens say "kamu",
  supervisor screens use the neutral form. Code, comments and commits are English.
- The ledger changes only through `recordMovements` (`src/server/ledger`), inside a transaction,
  and `nextReceiptNo` is called last in the sale transaction. Raw SQL on the shared postgres.js
  client cannot take Date or object parameters (Drizzle replaces its serializers).
- Strict CSP with a per request nonce (`src/proxy.ts`). Client components must not pass
  functions or components as props from server components (resolve icons by key).
- UI: touch targets at least 48px, tabular numerals for money, light and dark theme from
  `src/styles/tokens.css` only, WCAG AA, every list has loading, empty and error states.

## 5. Stack (exact pins live in package.json)

Node 24, pnpm 12, TypeScript 6.0 (not 7), Next.js 16 (Turbopack, `proxy.ts`), React 19,
PostgreSQL 18, Drizzle ORM 0.45 + drizzle-kit, postgres.js, Zod 4, Tailwind 4 + shadcn/ui
(Radix), TanStack Query, Recharts, Serwist (`@serwist/turbopack`), Dexie, `@node-rs/argon2`,
web-push, pino, exceljs, Biome, Vitest 5, Playwright, fast-check, Testcontainers.
Next.js docs are bundled at `node_modules/next/dist/docs`; read the relevant page before using
a Next API. Do not rely on memory for any library API or version.

## 6. Commands

| Command | What it does |
|---|---|
| `pnpm dev:up` | Start dev PostgreSQL (Docker), wait until healthy, run `next dev` |
| `pnpm dev:down` | Stop the dev database |
| `pnpm verify` | check:rules + Biome + `tsc --noEmit` + unit + integration tests (Docker) + production build |
| `pnpm verify:e2e` | Build, then Playwright (mobile and desktop) against the standalone server |
| `pnpm test:unit` / `pnpm test:integration` / `pnpm test:e2e` | Vitest unit / Vitest integration (Testcontainers PostgreSQL) / Playwright |
| `pnpm check:rules` | Scan for the never do list (`scripts/check-rules.ts`) |
| `pnpm perf:bundle` | Compressed JS per route vs the 200 KB BA budget (`--files` for a breakdown). Build first |
| `pnpm lint` / `pnpm format` | Biome check / write |
| `pnpm build` then `pnpm start` | Production build, run the standalone server |
| `pnpm db:generate` | Generate the next migration from schema changes (hand written SQL: `--custom`) |
| `pnpm db:migrate` / `db:reset` / `db:reconcile` | Apply migrations (migrator role) / rebuild the local database / check ledger vs balances |
| `pnpm db:seed` / `pnpm docs:openapi` | Load demo users, outlets, products, promotions, targets and 60 days of history (idempotent; `--no-history` skips the history) / regenerate `docs/openapi.json` |
| `pnpm db:seed:load` / `pnpm perf:report` | Build the 1.000.000 line load database `uriage_load` / measure the dashboard and write `docs/PERFORMANCE.md` |

A pre commit hook runs lint, typecheck and unit tests. Never skip it.
On Windows, Git Bash rewrites arguments that start with `/`; use `MSYS_NO_PATHCONV=1`.

## 7. Never do

- Floats or decimals for money; `parseFloat`, `toFixed`, `Math.round` in `src/domain`.
- Update or delete `stock_movements` or `audit_log` rows, or grant the app role that right.
- Trust client totals, prices or stock. The server recomputes everything.
- Business logic in route handlers, or authorization only in the UI.
- Em dash characters in any file (use commas, colons or parentheses).
- Geolocation, camera image storage, contacts or device identifiers beyond the session record.
- External SaaS, CDNs, Google Fonts, analytics or telemetry (Next telemetry is disabled).
- `dangerouslySetInnerHTML` without a reviewed sanitizer.
- Caching authenticated pages or API responses in the service worker.
- Add an entry to `minimumReleaseAgeExclude` or enable install scripts without a recorded reason
  in `pnpm-workspace.yaml`. If a pin is too new, pin the previous release.
- Commit secrets, `.env`, real data or build output.
- Start the next phase without the owner saying "lanjut".

`pnpm check:rules` enforces the mechanical items above.

## 8. Phase protocol

Work in phases (plan in `docs/PLAN.md`). After each phase: run `pnpm verify` (and
`pnpm verify:e2e` when UI changed), update docs and this file, commit with conventional commits
(one logical change each), then **STOP and wait for "lanjut"**. Never start the next phase on
your own.

Ambiguity that is not blocking: pick the most defensible option, implement it, and record it in
`docs/ASSUMPTIONS.md` (decision, reason, how to change). Ask the owner only when blocked or when
a wrong guess is expensive to undo.

### Phase report (section 19 of the spec): reply with exactly this and nothing else

1. **Hasil:** what now works (5 bullets max).
2. **Cara verifikasi:** exact commands and click path.
3. **Bukti:** `pnpm verify` result, test counts, budget numbers.
4. **Keputusan dan asumsi baru:** additions to ASSUMPTIONS or ADRs.
5. **Risiko dan kekurangan:** known gaps, honestly.
6. **Pertanyaan untuk owner:** only real blockers.
7. **Berikutnya:** one sentence on the next phase, then wait for "lanjut".

Longer working notes go to `docs/reports/phase-N.md`. Update `docs/EDGE_CASES.md` every phase.

### Phases

| # | Phase | Done when |
|---|---|---|
| 0 | Foundation | Shell renders on mobile and desktop, `pnpm verify` passes, dev env starts with one command |
| 1 | Database and domain core | Invariant and last unit race tests pass; `db:reset` and `db:migrate` work from empty |
| 2 | Auth, users, outlets, products, active outlet | Authorization matrix test passes; spv can import `products.sample.csv` |
| 3 | Stock initialization and sales (promo engine) | BA initializes an outlet, sells with promotions, stock drops correctly; every promo type tested; `PRICE_CHANGED` demonstrated |
| 4 | Requests and approvals | Each request type completes end to end, ledger reconciled, unauthorized actions rejected |
| 5 | Targets and BA home | Attainment matches an independent SQL check on seeded data, incl. returns and month boundaries |
| 6 | SPV dashboard and analytics | Every 4.10 definition verified against SQL; exports open; dashboard queries meet budget on the load dataset |
| 7 | Realtime, PWA, offline, push | Offline, flaky network and duplicate send tests pass; a BA sale appears live on the spv dashboard |
| 8 | Hardening, deployment, handover | Fresh machine to HTTPS using only `docs/DEPLOY.md`; backup restores; Definition of Done met |

### Definition of done (whole project, spec section 17)

All section 3 features work on a phone viewport and desktop; every section 4 rule is enforced on
the server and tested; `pnpm verify` green with Lighthouse and API budgets recorded; ledger
reconcile shows zero drift after seed, load seed and the full e2e suite; no em dashes, no hard
coded UI strings, no geolocation, no external SaaS calls (every e2e test already fails on a
request to a foreign origin); docs complete; final `docs/HANDOVER.md`.

Current status: **Phase 6 complete, waiting for "lanjut".**
