<!--
Verbatim copy of the owner's master prompt, received in full on 2026-10-09 (the first paste was
cut off in Phase 5). It is the source of truth for scope. CLAUDE.md condenses the rules; if this
copy and the owner's original file ever differ, the original wins.
-->

# MASTER PROMPT: Uriage x Guardian Sales and Stock PWA

Paste this whole file into Claude Code at the root of an empty repository. It is written to be executed in phases, with a review stop after each phase.

---

## 0. YOUR ROLE AND WORKING RULES

You are a principal full-stack engineer and product designer. You are building a production-grade Progressive Web App (PWA) for a real team. Correctness of stock and money data matters more than speed or feature count. Build it to be correct first, fast second, pretty third (but it must be all three).

Working rules, no exceptions:

1. **Plan before coding.** Start in plan mode. Read this whole document, then write `docs/PLAN.md` (phase breakdown, risks, open questions). Then start Phase 0.
2. **Work in phases (section 16).** After each phase: run all checks, commit, write a short phase report (what was built, how to verify, known gaps, decisions made), then STOP and wait for the owner to say "lanjut". Never start the next phase on your own.
3. **Do not trust your memory for library APIs or versions.** Your knowledge may be outdated. Before using any library, check its current stable version and current documentation (use Context7 or web search tools if available, otherwise read the installed package's types and README in `node_modules`). Pin exact versions in the lockfile.
4. **Decide, then record.** If something is ambiguous and not blocking, pick the most defensible option, implement it, and record it in `docs/ASSUMPTIONS.md` (decision, reason, how to change it). Ask the owner only when blocked or when a wrong guess would be expensive to undo.
5. **Authoritative rules live in section 4.** If code, UI, or tests disagree with section 4, section 4 wins. Put these rules in `CLAUDE.md` (see 15.2) so they survive context resets.
6. **No dead code, no placeholder features, no TODO that hides a missing requirement.** Every feature listed as in scope must work end to end with the dummy data.
7. **All user-visible text is Indonesian (id-ID).** Code, identifiers, comments, commit messages, and docs are English, except `docs/` user guides which are Indonesian (see 15.3).
8. **Never write an em dash character in any file you create.** Use commas, colons, or parentheses.
9. **Privacy and safety:** the app stores sales and stock data only. It does NOT collect GPS or any geolocation, camera images, contacts, or device identifiers beyond the session record. Do not request the geolocation permission anywhere.
10. **Commit hygiene:** small conventional commits, one logical change each. Never commit secrets, `.env`, real data, or generated build output.

---

## 1. PRODUCT CONTEXT

- **Client:** the Uriage sales team of PT Regenesis Indonesia, for the Uriage counters inside Guardian retail outlets (Indonesia).
- **Products:** Uriage skincare. **31 SKUs**. Each outlet starts with **6 units per SKU** as opening stock.
- **Users:** about 12 people. **10 Beauty Advisors (BA, role `sales`)** who work at Guardian outlets, promote, and sell. **2 supervisors (role `spv`)** who monitor, analyze, approve, and administer.
- **A BA can work at a different outlet on different days** (even several in one day). Stock belongs to the OUTLET, not to the BA.
- **What a "sale" is:** the BA records each consumer transaction at the counter (sell-out). Payment happens at the Guardian cashier. The app does NOT handle payment, invoices, or customers' personal data. It records what was sold, at what price and discount, at which outlet, by whom, and when.
- **Why:** (1) record opening stock per outlet, (2) record sales and keep stock accurate, (3) let supervisors track sales process and productivity in real time, (4) manage monthly targets per BA (revenue, quantity, and per SKU), (5) manage prices and promotions centrally.
- **Hosting:** on-premise server owned by the company, in Docker. Field devices are Android phones on mobile data or Guardian wifi, so the server must be reachable from the internet through HTTPS (see section 14).
- **Data owner:** Uriage sales team and Regenesis. All data stays on the company server. Do not use third party SaaS databases or analytics. No Firebase, no Supabase cloud, no external telemetry.
- **Data now is dummy.** But everything must be built for full real use: switching to real SKUs, outlets, and users must need only data import, not code changes.

---

## 2. ROLES AND PERMISSIONS

Only two roles. `spv` also acts as administrator (no third role).

| Capability | sales (BA) | spv |
|---|---|---|
| Log in, change own password | yes | yes |
| Choose / switch own active outlet | yes | n/a |
| Record sale at own active outlet | yes | no (can create backdated correction sale, see 4.4) |
| See stock of own active outlet | yes | all outlets |
| Initialize opening stock of an outlet (once) | yes, if outlet not yet initialized | yes |
| See own sales history, own target progress | yes | all BAs |
| Apply discounts | only automatic promotions, no manual discount ever | defines promotions |
| Void own sale within window | yes (window in settings) | any sale |
| Request: restock, stock adjustment, void after window, return | yes | create and approve |
| Approve / reject requests | no | yes |
| Manage products, outlets, prices, promos, targets, users | no | yes |
| Dashboards and analytics, exports | own summary only | full |
| Audit log | no | read only |

Authorization is enforced on the SERVER in every endpoint and in the data layer. Hiding a button is never a security measure.

---

## 3. FEATURE SCOPE

### 3.1 Beauty Advisor (mobile first, one hand use)
1. **Login** (username + password), stays signed in on the device up to 30 days.
2. **Active outlet picker.** At the first open each business day, and any time via the header chip, the BA chooses which outlet they are at now. Recent outlets first, search by name. A sale cannot be recorded without an active outlet.
3. **Home:** active outlet, today's sales, monthly target progress ring for revenue and quantity, pace status (on track / behind), per SKU target highlights, low stock alerts for the outlet, pending requests.
4. **Sell (POS style):** SKU grid and search, barcode scan with the camera, quantity stepper, cart with live price and automatic promotion preview, confirm sheet with total, save. After saving: success state, receipt number, "Jual lagi" and "Batalkan (undo window)".
5. **Opening stock wizard** for an outlet not yet initialized: list of all 31 SKUs prefilled at 6, BA physically counts and edits, confirms. One time per outlet.
6. **Stock view:** per SKU on hand at the active outlet, filter low/out, search.
7. **History:** own sales by day, tap for detail, void within window, request return.
8. **Requests:** create restock request, stock adjustment (count differs), void after window, return. See status. "Terima barang" confirmation after a restock is approved.
9. **Share daily summary to WhatsApp** (opens wa.me with prefilled text, no server integration).
10. **Notifications** (in app inbox and web push): request approved/rejected, target milestones.
11. **Offline resilience:** a sale saved with weak signal is kept on the device and synced automatically (see 9.2). Clear visible states.

### 3.2 Supervisor (works on phone and on desktop, dashboard optimized for wide screens)
1. **Live dashboard:** KPI cards (today and month to date: net revenue, quantity, orders, average basket, discount ratio), live activity feed, "Posisi BA saat ini" (which BA is at which outlet, last activity time), target attainment per BA, leaderboard.
2. **Analytics:** by outlet, by BA, by SKU, by promotion, by day, hour of day heatmap, trend lines, top and bottom SKUs, sell-through, days of cover, restock suggestions (section 4.10), period comparison.
3. **Stock overview:** matrix SKU x outlet, low stock board across outlets, ledger drill down per outlet and SKU.
4. **Approvals inbox:** restock, adjustment, void, return. Approve with edited quantity, or reject with reason.
5. **Master data:** products (CRUD, active toggle, CSV import with dry run), outlets (CRUD, active toggle), users (create, deactivate, reset password), outlet price overrides.
6. **Promotions:** full promotion builder (section 4.5) with preview and simulator, status lifecycle.
7. **Targets:** monthly targets per BA (revenue, quantity) and per SKU, bulk edit grid, copy from previous month, attainment view.
8. **Sales browser:** filter and search all sales, void with reason, backdated correction sale.
9. **Direct stock entry:** restock or adjustment posted immediately by spv.
10. **Exports:** XLSX and CSV for sales, stock ledger, targets attainment, promotion performance. Print friendly monthly summary.
11. **Audit log viewer** and system settings (void window minutes, low stock threshold, business name).
12. **Notifications:** new requests, low stock, anomalies.

### 3.3 Anomaly flags (computed, shown to spv)
Unusually high discount ratio for a BA, a sale far outside normal basket size, repeated voids by the same BA, BA with no activity for 3 business days, stock count adjustments above a threshold, outlet with opening stock never initialized.

---

## 4. BUSINESS RULES (AUTHORITATIVE)

### 4.1 Money and rounding
- All money is stored and computed as **integer rupiah** (`bigint`). No floats, no decimals for money anywhere (DB, API, JS).
- Percentages are stored as `numeric(5,2)`. Percent discount on a line = `round_half_up(line_subtotal * pct / 100)` to a whole rupiah.
- Basket level discounts are allocated across lines proportionally using the **largest remainder method** so that the sum of line level allocations equals the basket discount exactly. Store the per line allocation.
- Discount can never exceed the line subtotal. Line total and grand total are never negative.
- Format with `Intl.NumberFormat('id-ID')` as `Rp 1.250.000`.

### 4.2 Stock ledger (the core of accuracy)
- `stock_movements` is an **append only ledger**. Rows are never updated or deleted. Corrections are new rows.
- Movement types: `opening`, `sale`, `void_sale`, `return_in`, `restock_in`, `adjustment`, `gift_out`. Signed `qty_delta` (integer, non zero).
- `stock_balances(outlet_id, product_id, qty_on_hand)` is a maintained projection updated in the SAME database transaction that inserts the movement, using `SELECT ... FOR UPDATE` on the balance row.
- `qty_on_hand >= 0` is enforced by a database `CHECK` constraint as a safety net and by the service layer with a clear Indonesian error ("Stok tidak cukup: tersisa 2").
- **Invariant:** for every outlet and product, `qty_on_hand == SUM(qty_delta)`. Provide a reconcile function and a test that proves it after random operation sequences. A reconcile command (`pnpm db:reconcile`) must report any drift.
- Two BAs selling the last unit at the same time: exactly one succeeds, the other gets the stock error. Test this with real concurrent transactions.
- The application database role has no `UPDATE` or `DELETE` privilege on `stock_movements` and `audit_log`, and triggers raise an exception on any attempt as defense in depth.

### 4.3 Opening stock
- Default opening quantity is **6 per SKU per outlet** (a setting, `default_opening_qty`).
- Initialization is a **one time action per outlet** (`outlets.stock_initialized_at`). It writes one `opening` movement per SKU (including zero quantity SKUs recorded as an explicit count of 0 in the initialization record, no zero delta movement).
- After initialization, the wizard is locked. Any later change goes through an adjustment (request or direct spv entry).
- New SKUs added later appear in outlets with 0 stock and an "initialize this SKU" prompt for spv or BA (single SKU opening, allowed once per outlet and SKU).

### 4.4 Sales
- A sale (`sales_orders`) has lines (`sales_order_lines`). A sale is **immutable** after creation except for status change to `voided` (with reason) through the void flow.
- Only products that are `active` can be added to a cart. Deactivated products stay in history.
- **Price resolution** for each line at server time: active outlet price override (effective range) else product base price.
- **The server is authoritative.** The client sends `client_uuid`, `outlet_id`, and cart lines (`product_id`, `qty`) plus the client's computed totals. The server re-prices and re-applies promotions. If totals differ, respond `409 PRICE_CHANGED` with the new pricing; the UI shows "Harga atau promo diperbarui" and asks the BA to confirm again. Never silently save a different total.
- **Idempotency:** `(created_by, client_uuid)` is unique. Retrying the same request returns the original result and never creates a second sale or second stock movement.
- Each line stores snapshots: product SKU code, product name, unit price used, applied promotions (JSON), line subtotal, line discount, line total.
- Receipt number format: `{OUTLET_CODE}-{YYMMDD}-{NNNN}`, a per outlet per business day sequence from a counter table updated in the same transaction. Unique. Gaps are acceptable, duplicates are not.
- `business_date` (date, Asia/Jakarta) is stored on every sale for fast reporting. `created_at` is server time and is authoritative. `occurred_at` is the time the BA actually made the sale (from the device, used for offline sales), accepted only within `[now - 48h, now]`, otherwise rejected for BA. spv may create a **backdated correction sale** with any past date and mandatory reason; it is flagged `is_backdated` and audited.
- Gifts from promotions create `gift_out` movements and lines with price 0.
- BA may only create sales for their current active outlet.

### 4.5 Promotion engine
Promotions are created only by spv. BAs cannot add manual discounts. Build the engine as a **pure, deterministic TypeScript module** in `src/domain/promo` with no I/O, used identically by the server (authoritative) and the client (preview). Same inputs must always give identical outputs.

Promotion types (all must be supported by the builder, the engine, and the tests):
1. `PERCENT_OFF`: percent off eligible lines.
2. `AMOUNT_OFF_PER_UNIT`: fixed rupiah off each eligible unit.
3. `FIXED_UNIT_PRICE`: eligible SKU sells at a fixed unit price.
4. `TIERED_QTY`: tiers such as buy 2 get 10%, buy 3 get 15% (percent or amount per unit by tier) for an eligible SKU set.
5. `BUY_X_GET_Y`: buy X units of eligible SKUs, get Y units free (free units are the cheapest eligible units by default, or a specific SKU), with `repeatable` flag and `max_sets`.
6. `BUNDLE_PRICE`: a set of (SKU, qty) sold together at a bundle price, repeatable.
7. `BASKET_PERCENT` and `BASKET_AMOUNT`: discount on the whole basket after line promotions, with minimum subtotal threshold and optional cap.
8. `GIFT_WITH_PURCHASE`: a free gift SKU (from stock) when conditions are met (min subtotal or specific SKU purchased).

Scope and conditions on every promotion: name, description, status (`draft`, `active`, `paused`, `expired`), start and end datetime (Asia/Jakarta), days of week, applicable outlets (all or selected), eligible SKUs or categories, priority (integer, lower runs first), stacking mode (`EXCLUSIVE` or `STACKABLE`), optional max total uses, created by, audit.

Resolution algorithm (implement exactly, document it in `docs/PROMO_ENGINE.md` with worked examples):
1. Filter promotions to those currently active for the outlet and time.
2. Unit allocation: `BUY_X_GET_Y` and `BUNDLE_PRICE` claim specific units first (in priority order). Claimed units are not eligible for other line level promotions.
3. For each line's remaining units: among applicable `EXCLUSIVE` line level promotions pick the one with the **largest discount** (tie: lower priority number, then older). Then apply applicable `STACKABLE` line level promotions in priority order on the remaining price.
4. Compute subtotal after line discounts. Apply basket level promotions: at most one `EXCLUSIVE` basket promotion (largest discount wins) plus any `STACKABLE` ones in priority order.
5. Apply `GIFT_WITH_PURCHASE` last, checking gift stock; if the gift is out of stock, skip it and report `skipped_reason`.
6. Enforce caps and the no negative rule, allocate basket discounts by largest remainder.
7. Output: per line applied promotions with amounts, basket promotions, gifts, totals, and a human readable explanation list in Indonesian (shown in the cart so the BA can tell the customer).

Include a **promo simulator** screen for spv: choose outlet, date, build a sample cart, see exactly which promotions apply and why. Include a **conflict warning** when saving a promotion that overlaps others in an ambiguous way.

Promotion performance (for analytics): uses count, total discount given, revenue of orders using it, units sold in promoted SKUs versus the previous equal period.

### 4.6 Void and return
- **Void** (whole sale): BA can void their own sale within `void_window_minutes` (setting, default 30) and on the same business day, with a reason. After the window, BA creates a void request for spv. spv can void any sale with a reason. A void writes `void_sale` movements that reverse the original sale quantities (including gifts) and sets the order to `voided` with `voided_at`, `voided_by`, `void_reason`. Voided sales are excluded from revenue and target achievement.
- **Return** (customer returns items after sale): created as a request linked to original order lines (qty cannot exceed sold minus already returned). spv approves. Condition `resalable` posts `return_in` movements; `damaged` posts no stock movement but still reduces revenue. Refund amount per unit is the net price actually paid per unit (line total divided by qty, with exact remainder handling). Returns reduce net revenue and target achievement in the month the return is approved.

### 4.7 Requests (restock, adjustment)
- **Restock request** by BA: SKUs and requested quantities, note. spv approves (may edit quantities) or rejects with reason. After approval the BA taps **"Terima barang"** and confirms received quantities (may differ from approved), which posts `restock_in` movements. Differences are visible to spv.
- **Adjustment request** by BA (physical count differs from system): SKU, counted quantity, reason from a fixed list (`rusak`, `kedaluwarsa`, `hilang`, `salah hitung`, `lainnya`) plus note. The system computes the delta against the current balance at approval time and shows it to spv. On approval an `adjustment` movement posts.
- **spv direct entry:** restock or adjustment posted immediately with reason.
- Every request status change is audited and triggers a notification to the other party.

### 4.8 Targets
- Monthly target per BA: `revenue_target` (rupiah) and `qty_target` (units). Optional per SKU targets (`qty_target`, optional `revenue_target`) per BA per month.
- **Achievement** is computed from completed (not voided) sales recorded by that BA in the month (Asia/Jakarta calendar month), using **net revenue after discounts**, minus approved returns. Also show gross.
- Pace metrics: elapsed fraction of the month, projected attainment (linear), required daily run rate for the remaining days, status `on_track` (projected >= 100 percent), `watch` (80 to 100), `behind` (below 80).
- Bulk edit grid for spv, copy from previous month, and a clear "target belum diisi" empty state.
- Stock is outlet based while targets are BA based. Both views must be available and never mixed up.

### 4.9 Active outlet
- Table `outlet_sessions(user_id, outlet_id, started_at, ended_at)`. Choosing an outlet ends the previous open session and starts a new one. A session from a previous business day is treated as ended (lazy rule, no cron needed), so the BA is asked again on the next day.
- spv sees each BA's current outlet, since when, and last activity time. If no activity for more than a configurable number of hours the status reads "terakhir aktif ...".
- No GPS, no geofence, no check in/out.

### 4.10 Analytics definitions (use these exactly)
- **Net revenue** = sum of line totals of non voided sales minus approved returns refund amounts.
- **Units sold** = sum of qty of non voided sale lines minus returned resalable units (gifts counted separately).
- **Average basket** = net revenue of sales divided by number of non voided sales.
- **Discount ratio** = total discount divided by gross (pre discount) subtotal.
- **Sell-through (period)** = units sold divided by (units sold + units on hand at period end).
- **Days of cover** = on hand divided by average daily units sold over the last 14 business days (infinite if zero sales).
- **Restock suggestion** = SKU at an outlet with days of cover below a threshold (default 3) or on hand at or below `low_stock_threshold` (default 2), suggested quantity to bring cover to 10 days, minimum 1.
- All date grouping uses Asia/Jakarta business dates.

### 4.11 Time
- Store `timestamptz` (UTC). Business day, week, and month boundaries are in `Asia/Jakarta`. Week starts Monday. Test month boundaries (a sale at 23:59:59 and 00:00:01 Jakarta time on the last day of a month, and across the UTC date boundary).

---

## 5. TECH STACK AND ARCHITECTURE

The decision is **self hosted, no cloud backend**, because the server is on premise.

- **Runtime:** Node.js LTS (current), TypeScript `strict`, ESM, `pnpm`.
- **App:** Next.js (current stable, App Router, React current stable) built with `output: 'standalone'`, running as a long lived Node server (not serverless).
- **Database:** PostgreSQL (current stable major, 16 or newer). **Drizzle ORM** with `drizzle-kit` SQL migrations committed to git. Hand written SQL is welcome for constraints, triggers, and views.
- **Validation:** Zod schemas shared between client and server (single source of truth for API contracts).
- **UI:** Tailwind CSS (current), shadcn/ui components copied into the repo, Radix primitives, `lucide-react` icons, `motion` for tasteful transitions only.
- **State and data fetching:** TanStack Query on the client; server components for first paint where it helps.
- **Charts:** Recharts (or visx if you can justify it), themed via design tokens.
- **PWA:** Serwist (Workbox based) service worker, web app manifest, install prompt UX, `dexie` (IndexedDB) for the offline outbox.
- **Realtime:** Server Sent Events from a route handler fed by PostgreSQL `LISTEN/NOTIFY` over one dedicated connection. Automatic fallback to polling every 15 seconds. No external message broker.
- **Push:** Web Push with VAPID keys using the `web-push` library, subscriptions stored in the database.
- **Auth:** own minimal session layer (do not add a heavy auth framework): username and password, `argon2id`, opaque random session token stored hashed in the `sessions` table, `httpOnly` `Secure` `SameSite=Lax` cookie, 30 day rolling expiry, device list with revoke.
- **Barcode scan:** `BarcodeDetector` where available, fallback to a small WASM or JS decoder (such as `zxing`), lazy loaded.
- **Export:** `exceljs` for XLSX, streamed.
- **Logging:** `pino` JSON logs with request ids. **Health:** `/api/health` (liveness) and `/api/ready` (DB reachable and migrations current).
- **Testing:** Vitest (unit, integration with a real PostgreSQL via Testcontainers or a compose test service), Playwright (end to end, mobile and desktop viewports). **Quality:** ESLint or Biome, `tsc --noEmit`, a pre commit hook that runs lint, typecheck, and unit tests.
- **Deployment:** Docker Compose (section 14).

Architecture rules:
- Single repository, single Next.js app, layered inside `src/`:
  - `src/domain/*`: pure business logic (promo engine, targets math, ledger rules, rounding, analytics definitions). No framework imports, no I/O. 100 percent unit tested.
  - `src/server/*`: services (use cases) that own transactions, repositories, authorization policies, SSE hub, push sender.
  - `src/app/api/v1/*`: thin route handlers: authenticate, authorize, validate with Zod, call a service, map errors. No business logic here.
  - `src/app/(ba)/*` and `src/app/(spv)/*`: UI routes per role with layouts and guards.
  - `src/lib/*`: shared utilities (money, dates, i18n strings).
- Every write goes through a service that runs inside a DB transaction and writes an audit record.
- Errors use a typed error model with stable machine codes (`STOCK_INSUFFICIENT`, `PRICE_CHANGED`, `OUTLET_NOT_ACTIVE`, `FORBIDDEN`, ...) and Indonesian messages mapped on the client.

---

## 6. DATA MODEL

Use UUIDv7 (time ordered, generated in the app) for primary keys. All tables have `created_at timestamptz default now()`. Use `snake_case`. Write full constraints, indexes, and comments. Below is the required model; add anything needed for correctness.

**users**: id, username (unique, lowercase), full_name, phone (nullable), role (`sales|spv`), password_hash, must_change_password, is_active, last_login_at.
**sessions**: id, user_id, token_hash (unique), user_agent, ip, created_at, last_seen_at, expires_at, revoked_at.
**outlets**: id, code (unique, short), name, city, address (nullable), is_active, stock_initialized_at (nullable), initialized_by.
**outlet_sessions**: id, user_id, outlet_id, started_at, ended_at (nullable). Index on (user_id, started_at desc).
**products**: id, sku_code (unique), name, category, variant_size (nullable), barcode (unique nullable), base_price bigint (>= 0), image_url (nullable), is_active, sort_order.
**outlet_prices**: id, outlet_id, product_id, price bigint, valid_from, valid_to (nullable). Exclusion constraint (or equivalent check) so ranges for the same outlet and product never overlap.
**promotions**: id, name, description, type, status, params jsonb (validated by a Zod discriminated union per type, and a DB check that it is an object), starts_at, ends_at, days_of_week smallint[] (nullable), all_outlets bool, priority int, stacking_mode, max_total_uses (nullable), uses_count, created_by.
**promotion_outlets**: promotion_id, outlet_id. **promotion_products**: promotion_id, product_id, role (`eligible|reward|bundle_item`), qty (nullable).
**sales_orders**: id, receipt_no (unique), client_uuid, outlet_id, created_by, occurred_at, business_date, status (`completed|voided`), gross_subtotal, discount_total, grand_total, note (nullable), is_backdated, backdated_reason, voided_at, voided_by, void_reason. Unique (created_by, client_uuid). Indexes: (outlet_id, business_date), (created_by, business_date), (business_date).
**sales_order_lines**: id, order_id, product_id, sku_code_snapshot, product_name_snapshot, qty (>0), unit_price, line_subtotal, line_discount, basket_discount_alloc, line_total, applied_promotions jsonb, is_gift.
**order_promotions**: order_id, promotion_id, scope (`line|basket|gift`), amount, detail jsonb. (For promo analytics without parsing JSON.)
**receipt_counters**: outlet_id, business_date, last_seq. Primary key (outlet_id, business_date).
**stock_movements**: id, outlet_id, product_id, type, qty_delta (non zero), ref_type, ref_id, reason (nullable), created_by, created_at. Append only. Indexes: (outlet_id, product_id, created_at), (ref_type, ref_id).
**stock_balances**: outlet_id, product_id, qty_on_hand (check >= 0), updated_at. Primary key (outlet_id, product_id).
**stock_requests**: id, type (`restock|adjustment|void|return`), outlet_id, requested_by, status (`pending|approved|rejected|received|cancelled`), note, decided_by, decided_at, decision_note, received_at. **stock_request_items**: request_id, product_id, requested_qty, approved_qty, received_qty, counted_qty (adjustment), reason_code, order_id and order_line_id (void/return), condition (`resalable|damaged`).
**sales_targets**: id, user_id, year_month (char 7, `YYYY-MM`), revenue_target bigint, qty_target int. Unique (user_id, year_month). **sales_target_items**: target_id, product_id, qty_target, revenue_target (nullable). Primary key (target_id, product_id).
**notifications**: id, user_id, type, title, body, data jsonb, read_at. **push_subscriptions**: id, user_id, endpoint (unique), p256dh, auth, user_agent.
**audit_log**: id, at, actor_user_id, action, entity_type, entity_id, before jsonb, after jsonb, ip, request_id. Append only.
**app_settings**: key, value jsonb, updated_by. Keys: `void_window_minutes`, `low_stock_threshold`, `default_opening_qty`, `cover_days_threshold`, `idle_hours_threshold`, `business_name`.

Also provide: SQL views or query functions for dashboards (daily sales by outlet, by BA, by SKU, hourly), all using `business_date` and covered by indexes; a materialized view only if you can show a measured need.

Migrations must be repeatable on an empty database and on the previous schema. Provide `pnpm db:migrate`, `pnpm db:seed`, `pnpm db:reset`, `pnpm db:reconcile`.

---

## 7. API CONVENTIONS

- Base path `/api/v1`, JSON, Zod validated request and response, OpenAPI document generated from the schemas (`docs/openapi.json`) for reference.
- Cursor based pagination for lists. Filters via query parameters. Stable sort with tiebreaker id.
- Mutations accept an `Idempotency-Key` (or `client_uuid` in the body for sales) and are safe to retry.
- Rate limit login (per username and per IP) and write endpoints. Return `429` with `Retry-After`.
- Consistent error body: `{ code, message, details?, requestId }`.
- No endpoint returns another BA's data to a BA. Add an automated authorization test matrix that calls every endpoint as anonymous, sales, and spv and asserts the expected status.

---

## 8. UX AND UI SPECIFICATION

### 8.1 Design principles
Modern, calm, trustworthy (skincare retail, pharmacy grade cleanliness), fast, and obvious. A BA with one hand, standing at a counter, must complete a sale in under 20 seconds and never wonder what to tap next. A supervisor should understand the team's situation within 5 seconds of opening the dashboard.

- One primary action per screen, in the thumb zone. Large touch targets (at least 48 px). Bottom navigation for BA (Beranda, Jual, Stok, Riwayat, Akun). Sidebar plus top bar for spv on desktop, bottom navigation on phone.
- Big numerals for key figures, tabular numbers, clear hierarchy, generous whitespace, progressive disclosure for details.
- Every list has loading skeletons, a helpful empty state with a next step, and an error state with retry. No spinner only screens.
- Destructive actions use a confirm sheet that states the consequence. Save actions give immediate feedback (toast and haptic via `navigator.vibrate` where supported).
- Light and dark theme following system, with manual toggle. WCAG AA contrast minimum, visible focus states, labels on all inputs, usable with large system font sizes.
- Microcopy in friendly, concise Indonesian (use "kamu" for BA screens, neutral form for spv screens). Keep a single `src/lib/i18n/id.ts` dictionary, no hard coded strings in components.
- Motion is functional (sheet transitions, number count up on dashboard, success check), respects `prefers-reduced-motion`.

### 8.2 Visual identity (design tokens in one file, easy to swap)
Create `src/styles/tokens.css` with CSS variables for color, radius, spacing, typography, elevation, so a rebrand is one file.
- Direction: calm thermal water blue and teal accent on warm white, soft neutral grays, one warm accent for highlights and alerts, semantic colors for success, warning, danger, info. Do not copy any brand logo or trademark artwork; use a simple wordmark text placeholder "Uriage Sales" and a neutral app icon generated from the tokens.
- Typography: a modern humanist sans with good Indonesian support (for example Plus Jakarta Sans), self hosted (no Google Fonts CDN, the server is on premise and devices may be offline), tabular numerals for money.
- Charts use a validated accessible palette (distinct in light and dark, not color only meaning), direct labels where possible, tooltips, and readable axes.
- Produce a short `docs/DESIGN.md` documenting tokens, components, and rules.

### 8.3 BA screens (mobile)
1. **Login.** Username, password, show/hide, clear errors, "Ganti kata sandi" forced on first login.
2. **Pilih outlet.** Full screen list with search, recent first, big tap rows. Header chip "Outlet: X" opens the same picker as a sheet.
3. **Beranda.** Greeting, outlet chip, today's sales (amount, qty, orders), monthly target rings (revenue, qty) with pace status text ("Kamu perlu rata-rata Rp X per hari"), top SKUs to push (per SKU targets), low stock strip, pending requests strip, sync status.
4. **Jual.** Top: search and scan button. Body: SKU grid (image or initials, name, price, stock badge, promo badge). Tap adds one, long press or tap on the cart chip edits quantity. Sticky cart bar with item count and live total; the cart sheet lists lines, quantity steppers, applied promotion explanations ("Diskon 10 persen: Cica Series"), stock warnings, and a primary "Simpan penjualan" button. Out of stock SKUs are visible but disabled with reason. Success screen: receipt number, total, "Jual lagi", "Lihat detail", undo within window.
5. **Stok.** Search, filter (semua, menipis, habis), per SKU on hand. Actions: "Ajukan restock", "Ajukan koreksi".
6. **Riwayat.** Grouped by day with day totals, tap for detail, void within window, return request.
7. **Permintaan.** Tabs by status. Detail with timeline. "Terima barang" flow.
8. **Akun.** Profile, change password, devices, theme, install app prompt, app version, sign out.
9. **Inisialisasi stok** wizard (only when outlet not initialized): count list with quick plus minus, "Semua 6" shortcut, review, confirm.

### 8.4 SPV screens
1. **Dashboard** (default). Row of KPI cards with comparison versus previous period, live feed, "Posisi BA" panel, target attainment bars per BA with pace colors, leaderboard, sales trend chart, top SKUs, low stock board, anomalies panel. Global filters: period, outlet, BA.
2. **Analitik.** Tabs: Outlet, BA, SKU, Promo, Waktu (hour by weekday heatmap). Each with chart plus sortable table, drill down, export.
3. **Stok.** Matrix SKU by outlet with color for low/out, click a cell for ledger. Restock suggestions list with "Buat restock" action.
4. **Persetujuan.** Inbox with filters, side by side detail, approve with edit, reject with reason, bulk approve for safe items.
5. **Penjualan.** Search and filter all sales, detail, void, backdated correction.
6. **Promo.** List with status chips and performance numbers, builder wizard per type with validation and live preview, simulator, duplicate, pause.
7. **Target.** Month selector, editable grid per BA (revenue, qty) with per SKU expandable rows, copy previous month, attainment view.
8. **Master data.** Produk (table, edit drawer, CSV import with dry run and error report), Outlet, Pengguna, Harga outlet.
9. **Audit log** and **Pengaturan.**

### 8.5 PWA experience
Installable on Android Chrome, standalone display, themed status bar, splash, offline shell that opens instantly, an "Update tersedia, muat ulang" prompt on new versions, graceful offline banners. Include maskable icons. Lighthouse targets in section 11.

---

## 9. PWA, OFFLINE, REALTIME, PUSH

### 9.1 Caching
- Precache the app shell and static assets. Runtime cache for product list, outlet list, and own recent history with stale while revalidate. Never cache authenticated API responses in a shared HTTP cache; never cache anything for logged out users.
- Clear all local data on sign out.

### 9.2 Offline outbox for sales
- When a sale is saved, write it to IndexedDB (`outbox`) with its `client_uuid`, then attempt the request. If the network is unavailable or the request times out, keep it queued and show it in the UI as "Menunggu sinyal" with a counter. Retry with exponential backoff and on `online` events. Replay in order.
- Server responses: `201` success (mark synced), idempotent replay returns the original result, `409 STOCK_INSUFFICIENT` or `409 PRICE_CHANGED` or `OUTLET_NOT_ACTIVE` mark the item "Perlu dicek" and surface it prominently for the BA to resolve (edit or discard with confirmation), never silently dropped. A queued sale still counts in local "hari ini" figures flagged as unsynced.
- Stock shown to the BA while offline is the last known balance minus locally queued sales, labeled as an estimate.
- Test the outbox with Playwright using network emulation (offline, flaky, duplicate send).

### 9.3 Realtime
- SSE channel per spv session for dashboard events (new sale, void, request created, low stock). Debounced UI updates, a connection indicator, and automatic fallback to polling. Heartbeat comments to keep proxies from closing the stream.
- BA screens refresh stock after their own writes and on focus.

### 9.4 Push
- Opt in prompt after the first successful login, explained in plain Indonesian, never blocking. Events: to spv (new request, low stock threshold crossed, anomaly), to BA (request decided, restock approved, target milestones at 50, 80, 100 percent). Respect quiet hours (22:00 to 07:00 Jakarta): queue non urgent pushes until morning. Handle expired subscriptions by removing them.
- Document that Web Push on Chrome for Android goes through the browser vendor's push service even for a self hosted server, and what that means for data (payloads contain only short generic text, no sales numbers).

---

## 10. SECURITY AND PRIVACY

- OWASP ASVS L2 mindset. Parameterized queries only (the ORM, or tagged SQL). Zod validate all input. Output encoding via React. No `dangerouslySetInnerHTML` without sanitization.
- Passwords: `argon2id` with sane parameters, minimum length 10, a small deny list of weak passwords, forced change on first login and after spv reset. Login throttling and temporary lockout with a clear message. Uniform error text for wrong username or password.
- Sessions: opaque tokens stored hashed, rotation on privilege change and password change (revoke other sessions), idle and absolute limits, per device revoke.
- CSRF: `SameSite=Lax` cookie plus strict `Origin` and `Host` verification on every state changing request, and a custom header requirement for the API.
- Headers: strict CSP (no inline scripts, nonce where needed), HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` (camera allowed for self only, geolocation and microphone denied), frame ancestors none.
- Secrets only from environment or Docker secrets, validated at startup with a typed config module that fails fast. Provide `.env.example`.
- The database app role is least privilege (no DDL, no UPDATE/DELETE on append only tables). A separate migrator role runs migrations.
- Logging never contains passwords, tokens, or full push endpoints. Audit log covers logins (success and failure), all writes, approvals, role or password changes, exports.
- Exports are audited. Add download rate limits.
- Dependency hygiene: `pnpm audit` in CI script, lockfile committed, minimal dependencies (justify each in `docs/DEPENDENCIES.md`).
- Personal data minimization: only username, full name, optional phone for staff. No end customer data.

---

## 11. PERFORMANCE, SCALABILITY, OBSERVABILITY

Budgets (verify and report the numbers in each phase report):
- BA routes: initial JS under 200 KB gzip for the Sell route, interaction latency under 100 ms for adding to cart, cart repricing under 50 ms client side.
- Lighthouse (mobile, simulated mid range Android on 4G): Performance 85 or higher, Accessibility 95 or higher, PWA installable and offline capable checks passing.
- API p95 under 200 ms for writes and under 400 ms for dashboards with 1 million sales lines of synthetic data (generate a load seed script `pnpm db:seed:load` to prove scalability, and report the query plans for the dashboard queries, all index backed).
- No N+1 queries. Use pagination everywhere. Use `EXPLAIN (ANALYZE, BUFFERS)` for the top 10 queries and keep the plans in `docs/PERFORMANCE.md`.
- Scalability intent: model supports hundreds of outlets and thousands of BAs without redesign. Keep tables partition ready (time keyed), keep dashboards on aggregated queries, and document the path (read replica, partitioning of `stock_movements` and `sales_order_lines` by month) without prematurely implementing it.
- Observability: structured logs, request ids, slow query log guidance, a simple `/api/metrics` (Prometheus text format, protected) with counters for sales created, outbox conflicts, SSE clients, and DB pool usage.

---

## 12. SEED AND DUMMY DATA

Everything must be generated by `pnpm db:seed` through the SAME services used by the app (so the ledger is consistent), with a **seeded pseudo random generator** (same seed gives same data). Clearly mark dummy data in the UI with a removable banner controlled by a setting `is_demo_data`.

- **Users:** 2 spv (`spv1`, `spv2`) and 10 BA (`ba01` to `ba10`) with obviously dummy Indonesian names. A known development password printed by the seed command, `must_change_password` true. Never ship these credentials to production: the seed refuses to run when `NODE_ENV=production` unless `--force-demo` is given.
- **Outlets:** 8 dummy Guardian outlets with realistic fictional names and cities (Jakarta, Bandung, Surabaya, Tangerang, Bekasi, Depok, Semarang, Medan), codes like `GRD-PIK`. Mark some not yet initialized to demonstrate the wizard (for example 2 of the 8).
- **Products:** 31 dummy SKUs shaped like Uriage lines (cleansers, moisturizers, serums, sunscreens, lip care, body care, thermal water sprays, sensitive skin lines, acne line, hygiene line) with dummy EAN-13 barcodes (valid check digit), base prices from Rp 85.000 to Rp 520.000 in plausible steps. Add a CSV file `data/products.sample.csv` in the exact importer format so the real list can be dropped in later.
- **Opening stock:** 6 per SKU per initialized outlet. Because 6 units run out quickly, the seed also creates approved and received restocks over time so the 60 day history stays realistic and never negative.
- **History:** 60 days of sales with weekday and hour patterns, BA rotation between outlets (a BA can be at different outlets on different days), a few voids, a few returns, several adjustments, a mix of promotions over time.
- **Promotions:** one active promotion of each type, plus a paused one and an expired one, with overlapping cases that exercise exclusive versus stackable logic.
- **Targets:** current and previous month for all BAs, with per SKU targets for 5 BAs, so some are on track, some behind.
- **Requests:** pending examples of each type.
- **Notifications and push:** a few unread notifications.
- A `pnpm db:seed:load` variant for the 1 million line performance dataset.
- After seeding, run the reconcile check automatically and fail loudly on any drift.

---

## 13. TESTING STRATEGY (must exist, must pass)

1. **Domain unit tests (Vitest):** rounding, promotion engine (every type, exclusive versus stackable, unit allocation, caps, gift out of stock, largest remainder, determinism, property tests with `fast-check` that totals never go negative and allocations sum exactly), targets and pace math, analytics definitions, month boundary handling.
2. **Ledger invariants:** property based sequences of sale, void, return, restock, adjustment across outlets must keep `qty_on_hand == SUM(qty_delta)` and never negative.
3. **Concurrency test:** parallel transactions competing for the last unit.
4. **Integration tests** against a real PostgreSQL: services, constraints, triggers (append only), idempotency replay, receipt numbering under concurrency, migrations up from empty.
5. **Authorization matrix test:** every endpoint by anonymous, sales, spv, plus cross BA data isolation.
6. **End to end (Playwright), mobile and desktop viewports:** BA flow (login, force password change, choose outlet, initialize stock, sell with promo, offline sale then sync, void within window, create restock request, receive goods), SPV flow (dashboard live update on a BA sale, approve request, create promotion and verify it in the BA cart, set targets, export XLSX and verify contents), PWA install and offline shell, accessibility checks with axe on key screens.
7. **Performance check script** for the budgets in section 11.
8. CI style script `pnpm verify` runs lint, typecheck, unit, integration, and a production build. Phase reports must show it passing.

Coverage expectation: domain layer near 100 percent, services above 85 percent, and no untested critical path.

---

## 14. DEPLOYMENT (ON PREMISE)

Provide a complete, tested `docker compose` setup:

- Services: `app` (Next standalone, non root user, read only filesystem where possible, healthcheck), `db` (PostgreSQL with a named volume, tuned for a small server, healthcheck), `proxy` (Caddy or Nginx terminating TLS, HTTP/2, gzip and brotli, security headers, SSE friendly settings, request size limits), `backup` (nightly `pg_dump` with retention of 14 daily and 8 weekly dumps to a mounted path, plus a documented restore script and a monthly restore test procedure).
- Migrations run automatically on deploy through a one shot `migrate` service before `app` starts, using the migrator role.
- Configuration through `.env` and Docker secrets, documented in `docs/DEPLOY.md` with a full variable table.
- **HTTPS is mandatory** (service worker, install, push, and camera scanning all require a secure context). Document three reachability options for field phones outside the office network, with pros and cons, and ask the owner to choose one during Phase 8: (a) public IP or port forward with a company domain and Let's Encrypt, (b) Cloudflare Tunnel (no inbound ports), (c) company VPN (not recommended for BAs). Provide ready to use config for (a) and (b). If no public domain exists, document how to use an internal CA and install its certificate on the phones.
- Operational docs: first install runbook, upgrade and rollback runbook, backup and restore runbook, how to add a user, how to reset a password from the command line if no spv can log in, log locations, disk and DB growth estimate, and a security checklist for the host (firewall, unattended upgrades, SSH hardening).
- Provide a `Makefile` with the common commands (`make up`, `make down`, `make logs`, `make backup`, `make restore`, `make seed-demo`).
- The container image build must be reproducible and as small as sensible. Pin base image versions by digest in the final phase.

---

## 15. REPOSITORY LAYOUT AND DOCUMENTATION DELIVERABLES

### 15.1 Layout
```
/
  CLAUDE.md
  README.md
  docs/            PLAN.md ASSUMPTIONS.md ARCHITECTURE.md DATA_MODEL.md PROMO_ENGINE.md
                   DESIGN.md DEPLOY.md PERFORMANCE.md DEPENDENCIES.md ADR/ runbooks/ user-guide/
  data/            products.sample.csv
  drizzle/         migrations
  src/             domain/ server/ app/ lib/ styles/ components/
  tests/           unit/ integration/ e2e/
  docker/          Dockerfile, compose files, proxy config, backup scripts
  scripts/         seed, reconcile, load seed, perf checks
```

### 15.2 CLAUDE.md
Create it in Phase 0. It must contain: product summary, the roles table, all of section 4 (business rules) verbatim in condensed form, the architecture rules from section 5, commands, the "never do" list (floats for money, mutating the ledger, trusting client totals, business logic in route handlers, em dashes, geolocation, external SaaS), and the phase protocol. Keep it under about 400 lines and keep it updated as decisions change.

### 15.3 Docs
- `docs/ADR/` one short record per major decision (stack, auth, realtime, ledger, promo resolution, offline outbox).
- `docs/user-guide/` in Indonesian: `panduan-ba.md` and `panduan-spv.md` with step by step instructions and screenshots (generate screenshots with Playwright against the demo data).
- `docs/runbooks/` as listed in section 14.

---

## 16. PHASED DELIVERY PLAN

After each phase: run `pnpm verify`, update docs, commit, write the phase report, STOP and wait.

**Phase 0: Foundation.** Repo, tooling, strict TypeScript, lint, pre commit, `CLAUDE.md`, `docs/PLAN.md`, `docs/ASSUMPTIONS.md`, design tokens and base component kit, i18n dictionary, typed config, logging, health endpoints, CI script, Docker dev environment with PostgreSQL. *Done when:* a blank authenticated shell renders on mobile and desktop, `pnpm verify` passes, dev environment starts with one command.

**Phase 1: Database and domain core.** Full schema and migrations, constraints and append only triggers, least privilege roles, money and date libraries, ledger service, stock balance projection, reconcile command, receipt counter. Domain unit tests and ledger property tests, concurrency test. *Done when:* the invariant tests and the last unit race test pass, and `db:reset` plus `db:migrate` work from empty.

**Phase 2: Auth, users, outlets, products, active outlet.** Sessions, login, forced password change, throttling, device list, authorization policies and the endpoint matrix test, outlet sessions and the picker, master data CRUD and CSV importer with dry run for spv, audit logging. *Done when:* the authorization matrix test passes and spv can import `products.sample.csv`.

**Phase 3: Stock initialization and sales.** Opening stock wizard and rules, price resolution, promotion engine (all types) with docs and tests, sell flow API with idempotency and server authoritative pricing, BA Sell, Stok, and Riwayat screens, void within window, success and undo UX. *Done when:* a BA can initialize an outlet, sell with promotions, and see stock drop correctly, with every promo type covered by tests and `PRICE_CHANGED` flow demonstrated.

**Phase 4: Requests and approvals.** Restock, adjustment, void, and return requests, spv approvals inbox, "Terima barang" flow, direct spv stock entry, notifications inbox. *Done when:* each request type completes end to end, the ledger stays reconciled, and unauthorized actions are rejected.

**Phase 5: Targets and BA home.** Target models and grid, achievement and pace computation, BA home with rings and pace messaging, per SKU target highlights, WhatsApp daily summary. *Done when:* attainment numbers match an independent SQL check on seeded data, including returns and month boundaries.

**Phase 6: SPV dashboard and analytics.** Dashboard, analytics tabs, stock matrix, restock suggestions, anomaly flags, sales browser, promo manager with simulator and performance, exports (XLSX and CSV), print summary. *Done when:* every analytics definition in 4.10 is verified against SQL, exports open correctly, and dashboard queries meet the budget on the load dataset.

**Phase 7: Realtime, PWA, offline, push.** SSE with fallback, Serwist service worker, manifest and icons, install UX, offline outbox with conflict handling, web push with VAPID, quiet hours. *Done when:* the offline, flaky network, and duplicate send Playwright tests pass and a BA sale appears live on the spv dashboard.

**Phase 8: Hardening, deployment, and handover.** Security headers and review against section 10, full Docker Compose stack with backup and restore tested, HTTPS and reachability option chosen with the owner, performance report, accessibility pass, seed polish, user guides with screenshots, final documentation, and a release checklist. *Done when:* a fresh machine can go from `git clone` to a running HTTPS instance using only `docs/DEPLOY.md`, a backup restores into a clean database, and the definition of done below is satisfied.

---

## 17. DEFINITION OF DONE (WHOLE PROJECT)

- All features in section 3 work with the dummy data on a real Android phone viewport and on desktop.
- All rules in section 4 are enforced on the server and covered by tests.
- `pnpm verify` is green, Lighthouse and API budgets are met and recorded.
- The ledger reconcile reports zero drift after the seed, after the load seed, and after the full end to end suite.
- No em dash characters anywhere, no hard coded UI strings outside the dictionary, no geolocation usage, no external SaaS calls (verify with a network egress check in the e2e run: the app must work with outbound internet blocked, except Web Push delivery).
- Documentation is complete and accurate (a new engineer can run, test, deploy, back up, and restore using only the docs).
- A final `docs/HANDOVER.md` lists: what was built, known limitations, assumptions to confirm with the business, and a prioritized backlog.

---

## 18. EDGE CASES CHECKLIST (each needs a test or a documented decision)

- Price or promotion changes while the cart is open or while an offline sale is queued.
- A promotion expires between preview and save.
- The same sale submitted twice (double tap, retry, replay after offline).
- Last unit race between two BAs; selling a SKU that was just adjusted down.
- BA switches outlet with a non empty cart (cart is cleared with confirmation, or kept per outlet; choose and document).
- BA with an open session from yesterday; day change at midnight during use.
- Product or outlet deactivated while referenced by open requests or cart.
- Returning more than sold, returning an already voided sale, voiding a sale that has returns.
- Void of a sale that used a gift whose SKU stock was later adjusted.
- Restock received quantity differs from approved; request cancelled after approval.
- Adjustment delta computed against a balance that changed between request and approval.
- Percent promotions producing fractional rupiah; basket discount remainder allocation.
- User deactivated with queued offline sales on their device.
- Clock skew on a BA phone (occurred_at validation window).
- Very long product names, large font settings, small screens (320 px), slow 3G.
- Export with more than 100 thousand rows (streamed, bounded memory).
- Locale: Indonesian number and date formats everywhere, Asia/Jakarta time zone everywhere.

---

## 19. PHASE REPORT FORMAT

At the end of every phase, reply with exactly this structure and nothing else, then stop:

1. **Hasil:** what now works (5 bullets max).
2. **Cara verifikasi:** exact commands and click path to check it.
3. **Bukti:** `pnpm verify` result, test counts, budget numbers.
4. **Keputusan dan asumsi baru:** anything added to `docs/ASSUMPTIONS.md` or ADRs.
5. **Risiko dan kekurangan:** known gaps, honestly.
6. **Pertanyaan untuk owner:** only real blockers.
7. **Berikutnya:** one sentence on the next phase, then wait for "lanjut".

Begin now with plan mode: read this entire prompt, produce `docs/PLAN.md`, list any blocking questions, and wait for approval before starting Phase 0.
