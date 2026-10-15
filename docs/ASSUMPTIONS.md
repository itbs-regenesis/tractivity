# Assumptions and decisions

Format: **decision**, reason, how to change it. Newest phase last. Anything the owner should
double check is marked **(owner: confirm)**.

## Phase 0

### A1. The master prompt was truncated (RESOLVED)
The first paste was cut off in the middle of Phase 5. The owner then sent the full text, saved
verbatim as `docs/SPEC.md`. `docs/PLAN.md` and `CLAUDE.md` now use the real Phase 5 to 8
definitions, the Definition of Done (section 17), the edge case checklist (section 18, tracked in
`docs/EDGE_CASES.md`) and the mandatory report format (section 19). The inferred Phase 6 to 8
split was wrong in detail: SSE moved to Phase 7, exports and the promo manager to Phase 6.

### A2. TypeScript is pinned to 6.0.3, not 7.x
Reason: 7.x is the native port and has no JavaScript compiler API, which `next build` uses for
its type check; typescript-eslint also caps at below 6.1. Change: bump `typescript` when Next.js
documents TS 7 support, then run `pnpm verify`.

### A3. Biome replaces ESLint and Prettier
Reason: one tool, fewer dependencies, fast pre commit. The prompt allows either. Rules beyond
Biome's live in `scripts/check-rules.ts`. Change: add ESLint alongside if a needed rule is missing.

### A4. pnpm is installed with `npm install -g`, not corepack
Reason: `corepack enable` needs write access to `C:\Program Files\nodejs`, which needs admin
rights on this machine. The version is still pinned in `packageManager`. Change: on the Linux
server use `corepack enable`.

### A5. `lucide-react` is pinned to 1.52.0
Reason: 1.53.0 was published one day before and pnpm's release age gate held it back. pnpm
silently added an exclusion for it; that was reverted so the gate stays intact. Change: bump once
the version is old enough. Never add `minimumReleaseAgeExclude` entries.

### A6. Install scripts are denied by default
`pnpm-workspace.yaml` `allowBuilds` sets `simple-git-hooks`, `esbuild` and `@swc/core` to false.
Reason: supply chain safety. `simple-git-hooks` is run by our own `prepare` script; esbuild and
swc ship their binaries as separate optional packages, and esbuild was verified to run without
its postinstall. Change: set a package to true only with a written reason.

### A7. URL prefixes `/ba` and `/spv` instead of route groups
Reason: route groups do not change the URL, so both roles would collide on `/`. `CLAUDE.md`
section 4 reflects this. Change: not recommended.

### A8. Phase 0 has no authentication
Reason: auth is Phase 2 by the plan. `/` is a temporary entry page linking to both shells, and
the shells render without a guard. Do not deploy Phase 0 anywhere reachable. Change: Phase 2
replaces `/` with a login redirect and adds server side guards.

### A9. Navigation entries for unbuilt screens are disabled, not hidden or dead
They render as non links with a "Segera" label. Reason: shows the final information
architecture without 404 links. Change: set `available: true` in
`src/components/app-shell/nav-config.ts` in the phase that builds the screen.

### A10. CSP: nonce for scripts and styles, `'unsafe-inline'` only for style attributes
`style-src-attr 'unsafe-inline'`. Reason: Radix, charts and positioned popovers set `style=""`
attributes. Style attributes cannot run script, so this does not weaken script protection.
`worker-src 'self'` is explicit because `strict-dynamic` makes browsers ignore `'self'` under
`script-src`. `upgrade-insecure-requests` is added only when `APP_URL` is https. Change: tighten
once no library needs style attributes.

### A11. The request nonce is passed to a client component
`NonceBridge` hands the nonce to `react-style-singleton` (through `get-nonce`) so Radix scroll
lock can inject its style tag. Reason: without it the strict CSP blocks the tag and dialogs do
not lock scroll. Trade off: the nonce appears in the page payload; an attacker would already
need script execution to read it. Change: remove if Radix stops injecting styles.

### A12. `sonner` was removed; toasts will use Radix Toast
Reason: sonner injects an un-nonced `<style>` tag at runtime, which the strict CSP blocks. A toast
component is built in the phase that first needs one (Phase 2 or 3) so there is no untested code
now. Change: none needed.

### A13. Service worker does not use the library default cache
`src/app/sw.ts` precaches build assets only; document requests are `NetworkOnly` with an offline
fallback page; `skipWaiting` is false; `cacheOnNavigation` and `reloadOnOnline` are off. Reason:
the default stores pages and API responses, which are authenticated data on a possibly shared
phone; `reloadOnOnline` could discard an unsaved cart; an update must wait for the user's
accept. Change: the offline phase adds scoped reference data caching (products, outlets) that is
cleared on sign out, and the update prompt.

### A14. Theme is a cookie plus a server action, no theme library
`light-dark()` tokens follow the system by default; the cookie forces light or dark. Reason: no
inline script (CSP), no extra dependency, no flash because the server sets `data-theme`.

### A15. Money in JavaScript is a safe integer `number`
Database `bigint` is read with Drizzle `mode: 'number'`; helpers assert `Number.isSafeInteger`.
Reason: 1,000,000 lines at Rp 500,000 is 5e11, far below 2^53 (9e15). Change: switch to `bigint`
in JS only if totals can approach 9e15 (they cannot for this business).

### A16. PostgreSQL 18, volume mounted at `/var/lib/postgresql`
Reason: 18 is the current stable major (19 is beta). 18 images store data in a versioned
subdirectory, so the volume mounts one level above the old `.../data` path.

### A17. Development database credentials are public by design
`docker/compose.dev.yml` binds to 127.0.0.1 only and uses throwaway passwords. Production uses
Docker secrets (`*_FILE`) and never these values. Change: n/a.

### A18. Next.js telemetry is disabled
Run `next telemetry disable` (done on this machine), `NEXT_TELEMETRY_DISABLED=1` in `dev:up`,
`pnpm start`, and later in the Docker image. Reason: no external telemetry (prompt section 1).

### A19. `/api/ready` reports migrations as `not_checked`
The migrations table does not exist until Phase 1. The check is added then.

### A20. Dev `.env` is created automatically
`pnpm dev:up` copies `.env.example` to `.env` when missing. `.env` is gitignored. The values are
development only.

### A21. End to end tests run on 127.0.0.1:3100 against the standalone build
Reason: parity with the Docker image and no `localhost` IPv4/IPv6 ambiguity. Run `pnpm build`
first (`pnpm verify:e2e` does). Every test fails on a console error or CSP violation.

### A22. JavaScript budget headroom is small **(owner: confirm direction before Phase 3)**
Measured with `pnpm perf:bundle` (compressed JS a cold visitor downloads): `/` 158.5 KB, `/ba`
175.7 KB, `/spv` 176.1 KB, against a 200 KB budget for the BA Sell route. The framework baseline
(React and Next client runtime, about 117 KB) cannot shrink, and the Sell route has to fit its
cart, pricing and promo engine into roughly 24 KB on top of the BA shell. Known ways to reclaim
space, to apply when Sell is built and measured: replace `SerwistProvider` with a small custom
registration (about 5.5 KB gzip saved), load the barcode decoder, charts and Dexie lazily, and
avoid TanStack Query on the Sell route. The budget is checked by `pnpm perf:bundle` in every
phase report.

### A23. `next dev` agent file generation is disabled
`agentRules: false` in `next.config.ts`. Reason: Next 16.3+ writes an `AGENTS.md` into the repo on
every `next dev`; the text contains em dashes (forbidden here) and would leave the working tree
dirty. `CLAUDE.md` already instructs readers to use the docs bundled in `node_modules/next/dist/docs`.
Change: remove the option to let Next manage `AGENTS.md`, and commit the generated file.

### A24. The seed grows with the features
`pnpm db:seed` must use the app's own services, so it cannot be written before them. It is
extended phase by phase (schedule in `docs/PLAN.md`); the 60 day history with voids, returns and
targets lands in Phase 5 because that phase's done criterion is an SQL check on seeded data.
Change: none needed.

### A25. Two reports per phase
The owner's section 19 format (seven sections, nothing else) is the reply at the end of a phase.
Longer working notes go to `docs/reports/phase-N.md`. The Phase 0 report was first written in a
different structure and was reissued in the required format.

### A26. The browser is not allowed to reach any other origin
Every Playwright test fails on a request to an origin other than the app's own. This is the
"works with outbound internet blocked" rule from the Definition of Done, enforced from Phase 0
instead of checked once at the end. Web Push delivery is the documented exception in Phase 7.

## Phase 1

### A27. drizzle-orm is pinned to 0.45.3
0.45.4 was published the day before and pnpm's release age gate held it back (and added an
exclusion on its own, which was removed with the stale lockfile entries). drizzle-kit 0.31.11
was released together with 0.45.3. Change: bump once 0.45.4 is old enough. Never add
`minimumReleaseAgeExclude`.

### A28. Closed value sets are text with a CHECK, not Postgres enums
Roles, statuses, promotion and movement types and so on. Reason: adding a value to a native enum
is an `ALTER TYPE` that cannot run in every migration context; a CHECK is an ordinary
migration. The lists live once in `src/domain/enums.ts` and `src/domain/ledger.ts` and feed
both the CHECKs and the TypeScript types.

### A29. Primary keys are generated by the application, with no database default
UUIDv7 from the `uuid` package, as the spec says. Reason: works on PostgreSQL 16 and newer
(`uuidv7()` is native only in 18) and keeps ids known before the insert, which sales need for
movements and lines. Change: add `DEFAULT uuidv7()` in a migration if raw SQL inserts become
common.

### A30. The schema goes beyond the list in the spec, only where correctness needed it
- `stock_opening_counts`: records the counted quantity per SKU at initialization, including zero
  counts (4.3 says zeros are recorded "in the initialization record"). Its primary key also makes
  opening a SKU at an outlet a one time action.
- `stock_request_items.refund_amount`: 4.10 subtracts "approved returns refund amounts" from
  net revenue, so the refund must be stored somewhere.
- Constraints that mirror business rules: movement direction per type, adjustments need a
  reason, money arithmetic on orders and lines, void and backdated sales need details, request
  decisions carry who and when, one open outlet session per user, weekday values 1 to 7.
- `created_at` on every table except `audit_log` (its `at` is the creation time).

### A31. More tables are immutable than the spec requires
The spec requires the ledger and audit log to be append only. Also protected, with the same two
layers (no privilege for the app role, trigger for everyone): `sales_order_lines`,
`order_promotions`, `stock_opening_counts`. `sales_orders` cannot be deleted by anyone and can
change only from completed to voided (4.4: "immutable after creation except status change to
voided"). Change: only by a migration that drops a trigger on purpose.

### A32. Lock order, and the receipt counter serializes one outlet and day
Balance rows are locked in sorted (outlet, product) order (ADR 0004). The receipt counter row
stays locked until commit, so sales of one outlet on one day queue at that point. Acceptable at
about 12 users; `nextReceiptNo` documents that it should be called last in the transaction.

### A33. `db:reset` is for local databases only
It refuses `NODE_ENV=production` and any host other than localhost, 127.0.0.1, ::1 and `db`
unless `--force-remote` is passed. It works as the migrator by dropping and recreating the
`public` and `drizzle` schemas, so it needs no superuser.

### A34. Asia/Jakarta is treated as a fixed UTC+7
Indonesia's Jakarta zone has had no daylight saving since 1964, so business date, month and
week arithmetic uses the offset directly (`src/domain/dates.ts`) and needs no timezone data.
A property test compares it with `Intl` for random instants from 2000 to 2100. Change: none
unless the country changes its rules.

### A35. Drizzle changes the shared postgres.js client
Drizzle replaces the date, timestamp and JSON serializers of the client it wraps. Raw queries on
that client must pass such values as text with a cast (`max(created_at)::text`), and tests use a
separate client for raw SQL. Documented in `src/server/db/client.ts` and ADR 0005.

### A36. Readiness is stricter than "the database answers"
`/api/ready` is 200 only when the database answers and its migration history matches this
build (`current`). `pending`, `ahead` and `unknown` are 503. The journal is traced into the
standalone build (`outputFileTracingIncludes`).

### A37. Default settings the spec left open **(owner: confirm)**
`idle_hours_threshold` = 4 (hours without activity before a BA shows as "terakhir aktif ..."),
`is_demo_data` = false (the demo seed sets it to true). The other defaults come from the spec:
void window 30 minutes, low stock 2, opening quantity 6, cover threshold 3 days, business name
"Uriage Sales". Change: spv edits them in Pengaturan (Phase 6), or a new migration.

### A38. Percentages are decimal text in JSON, basis points in code
There is no standalone percentage column in the schema; percentages live inside
`promotions.params` as text such as "12.50" (the numeric(5,2) format). `parsePercent` turns that
into integer basis points with no floating point, and `percentOf` rounds half up (4.1).

### A39. `pnpm verify` needs Docker
It now runs the integration suite, which starts a PostgreSQL 18 container through Testcontainers
(about 30 seconds). If Docker is not running the integration step fails with a clear error; the
unit suite and lint still run without it.

### A40. Sessions: 30 days idle, 90 days absolute
A session cookie (`uriage_session`, httpOnly, SameSite=Lax, Secure when `APP_URL` is https) is
valid while used at least every 30 days and never beyond 90 days. Only the SHA-256 of the token is
stored. Changing a password revokes the account's other sessions; a supervisor reset revokes all.

### A41. Sign in throttle: 5 per username, 20 per address, 15 minutes
Counted in the database (`login_attempts`, migration 0005) so it survives restarts. Every failure
returns the same `INVALID_CREDENTIALS` message, and an unknown username still pays for one hash
check so timing does not reveal which accounts exist.

### A42. The rate limiter is in memory, for one app instance
Per user for signed in calls, per address for anonymous ones (30 per minute). The address is the
rightmost `x-forwarded-for` value, the one our own proxy appended. Running several app instances
would need a shared store; the deployment is a single instance (spec section 14).

### A43. CSV import is all or nothing
Any invalid row blocks the whole import; the dry run lists every problem by row. SKU codes and
outlet codes can never be edited after creation (receipts and reports refer to them).

### A44. Responses are validated against their schema outside production
`route()` checks each handler's output against its Zod schema in development and tests, so the
OpenAPI document cannot drift from reality. Production skips it for speed.

### A45. End to end accounts are split per project
Playwright runs phone and desktop in parallel, so each uses its own demo accounts. Global setup
reloads the seed, settles the forced password change of the shared accounts (finishing a change
revokes that account's other sessions, which would break parallel tests) and clears throttle rows.
The e2e run therefore needs the dev database (`pnpm dev:up`, `pnpm db:migrate`).


### A46. Promotion builder, simulator and conflict warnings come with the supervisor screens
Phase 3 delivers the engine, the sale flow and the BA screens. Promotions are created by
`src/server/seed/promotions.ts` (four demo promotions, kept active by `pnpm db:seed`) or by SQL
until the supervisor builder, simulator and conflict warning are built (Phase 6). Parameters
are validated when promotions are loaded; an invalid one is skipped and logged.
Promotion params keep percentages as text ("12.50", A38) and may name `categories`.

### A47. The engine returns structured explanations, not sentences
`Explanation` items carry names and amounts; `src/lib/i18n/promo.ts` renders the Indonesian
sentence. This keeps all UI text in the dictionary and the domain free of language.

### A48. The pricing moment
A BA sale is priced at the server time of the request (4.4: "at server time"). A supervisor
backdated correction is priced at its `occurredAt`. How a sale saved offline is priced when it
syncs is decided in Phase 7 (outbox); until then `occurredAt` from a BA only changes the
recorded time and business date.

### A49. Barcodes are typed or scanned by a keyboard device for now
The search box adds a product when the text equals its barcode exactly. Camera scanning
(BarcodeDetector with a ZXing fallback) is part of Phase 7 with the other device features.

### A50. A promotion use is counted once per sale; a void gives it back
`promotions.uses_count` goes up by one for each promotion that touched a sale and down by one
when that sale is voided. Promotions with a cap are locked first, in id order, so concurrent
sales cannot both take the last use (the loser gets `PRICE_CHANGED`, because without the
promotion its total differs).

### A51. Gift promotions ignore the stacking mode
All running gift promotions apply in priority order when their conditions hold (measured on the
subtotal after all discounts). A gift is given whole or skipped; stock is shared between gift
promotions and net of what the cart itself sells.

### A52. How buy X get Y picks units
The eligible unclaimed units are sorted most expensive first. `sets` groups of X+Y units are
claimed and the cheapest Y units of each group are free. With a reward SKU, X eligible units are
claimed per set and Y units of the reward SKU are free. Documented with examples in
`docs/PROMO_ENGINE.md`.

### A53. Tiers count units across the eligible unclaimed units of the cart
A tiered promotion looks at the total eligible units left after claims, picks the highest tier
reached, and applies it to every eligible line.

### A54. Basket thresholds use the subtotal after line discounts
The minimum of a basket promotion and a gift is measured after the discounts before it. Stackable
basket percentages apply to the running amount.

### A55. The BA void window starts at the server created_at
It is not measured from the device time. After the window (or on another business day) a BA gets
`VOID_NOT_ALLOWED`; the void request to a supervisor arrives in Phase 4. Undoing right after saving
needs a reason like any void (default text "Salah input", editable).

### A56. A supervisor can only record backdated correction sales
`POST /sales` as a supervisor requires `occurredAt` (in the past) and a reason, and flags the sale
`is_backdated`. A normal sale is the BA's. The supervisor screen for this comes in Phase 6.

### A57. Lock order in sale and void transactions
Capped promotions (id order), then stock balances (sorted outlet and product), then the receipt
counter last. A void takes locks in the same order. Both also write the audit record in the
same transaction (ADR 0007).

### A58. Limits per sale
At most 100 lines and 9.999 units per line; a product repeated in the request is merged into one line.
`PRICE_CHANGED` compares only the grand total, and carries the full new pricing in `details`.

### A59. End to end tests make a new outlet every run
Opening stock is one time and the ledger cannot be reset, so the sales specs create an outlet
(`E2E...`) with the supervisor account, run the wizard on it and sell there. Global setup
deactivates old `E2E` outlets and creates two extra BA accounts (`e2eba1`, `e2eba2`) that no other
test touches, because the active outlet belongs to the account.


### A60. A void request is one request with an item per sale line
The reason goes in the request note and is copied into the void when a supervisor approves
(`voidSaleTx`, the same code as a direct void). A BA may file it at any time; only one pending
void request per sale is allowed. Approving fails with `ALREADY_VOIDED` if the sale was voided
in the meantime; the supervisor then rejects it.

### A61. Returns
The refund of a return is computed on cumulative units (`src/domain/returns.ts`), so the refunds
of one line always add up to exactly what it paid. Pending return requests reserve their units;
only approved ones count as returned. Gift lines cannot be returned and a voided sale cannot take
returns. A sale that has an approved return cannot be voided as a whole (`CONFLICT`, reason
`has_returns`), because the void would put the returned units back a second time. A supervisor may
approve fewer units than requested, never more. `damaged` units are refunded and posted nowhere.
The refund counts in the month of the approval (`decided_at`), as the spec says.

### A62. Adjustments store the count; the change is computed under lock at approval
An adjustment request holds the counted quantity. When approved, the balance is read with a row
lock and the movement is `counted - balance`; a difference of zero posts nothing. While pending,
the screen shows the balance now and the change an approval would make.

### A63. Restock rules
The supervisor may edit approved quantities (also above the request), but all zero must be a
rejection. "Terima barang" is one confirmation by the requesting BA, with a received quantity for
every item, and posts `restock_in` for the received units. Differences against the approved
quantity are stored per item and flagged in the notification to supervisors. A BA can withdraw a
request only while it is pending.

### A64. Notifications are in app only for now
Written in the same transaction as the change. Every active supervisor gets new, withdrawn and
received requests; the BA gets decisions. The bell checks the unread count every minute and when
the tab becomes visible; live updates and Web Push come in Phase 7.

### A65. Direct entry
A supervisor can post a restock (with a reason) or an adjustment (a reason from the list and an
optional note) at once, for an active outlet that has been counted. It is audited and appears in
the ledger as `direct_entry`. It notifies nobody, because there is no other party.

### A66. End to end accounts for requests
The requests spec uses its own BA accounts (`e2eba3`, `e2eba4`): a BA's active outlet belongs to
the account, so sharing one with the sales spec made the two tests change each other's outlet.


### A67. How achievement is counted
Revenue achieved = `grand_total` of the BA's completed sales whose business date falls in the
month, minus the refunds of approved returns **approved in that month** (the month of approval,
`decided_at`, in Asia/Jakarta, even for a sale of an earlier month), credited to the BA who made
the sale. Gross = `gross_subtotal` before discounts and returns. Units achieved = non gift lines
minus resalable returned units, the 4.10 definition (a damaged return lowers revenue, not units).
A voided sale counts for nothing. The value can go below zero in a month with many returns; the
ring and the status treat it as zero.

### A68. Pace
Elapsed fraction counts today as elapsed (day 15 of 30 is 50 percent). The projection is linear
(`achieved * days in month / days elapsed`). The daily amount still needed divides what is missing
by the days after today, and by 1 on the last day (today is still open); it is rounded up so the
target is really reached. A future month is "sesuai target" (nothing is behind yet); a past month
is judged on its final number. Exactly 100 percent projected is on track, exactly 80 is watch.
All of it is integer arithmetic in basis points (`src/domain/targets.ts`).

### A69. Corrections entered by a supervisor are not credited to a BA's target
A backdated correction sale has the supervisor as `created_by`, so it counts for no BA target.
If the owner wants corrections credited to the BA whose sale it was, the sale needs an "on behalf
of" field (a migration and a screen); recorded as a decision for Phase 6.

### A70. Target milestones
In app notification when net revenue first reaches 50, 80 and 100 percent of the month target,
sent in the sale transaction. Only the highest milestone not yet announced is sent, so a sale that
jumps two thresholds gives one message. Falling back (a void or a return) never repeats or
withdraws one. Web Push of the same message is Phase 7.

### A71. The target grid saves only the BAs that were edited
Two supervisors can work in the grid at the same time. A save sends just the rows whose fields
were changed (found by a real concurrency problem in the e2e run, where one supervisor's save
overwrote the other's). Per SKU rows with a zero quantity and no revenue are not stored. Copying
from the previous month skips BAs that already have a target unless "overwrite" is sent.

### A72. WhatsApp summary
A plain `https://wa.me/?text=...` link with the day's totals and the month against the target, in
Indonesian. The app sends nothing; the BA chooses the chat inside WhatsApp.

### A73. End to end: a fresh BA per run for the home, targets and requests flows
Sales cannot be deleted, so a BA's month totals only grow. Global setup creates one new BA per
project per run (`e2eh<run id>m` and `d` for home and targets, `e2er...` for requests) and
deactivates the earlier ones. The assertion timeout is 10 s because both projects share one
server and argon2 hashing is deliberately slow.

### A74. Keep alive timeout of the Node server is 65 seconds
Node closes an idle keep-alive connection after 5 seconds, and a client or reverse proxy that
reuses it gets `ECONNRESET` (seen once in the e2e run). `scripts/start-standalone.mjs` sets
`KEEP_ALIVE_TIMEOUT=65000`; the Docker image must set the same variable, and it must stay longer
than the proxy's idle timeout toward the app (Phase 8).


### A75. Anomaly rules and their numbers
Computed on read, tunable in `ANOMALY_RULES` (`src/server/services/analytics.ts`):
a BA's discount ratio over 30 days is flagged at 10 percent or more and at least twice the team's
(5 sales minimum); a sale is "very large" at 3 times the 60 day average basket and at least
Rp 500.000; 3 or more voids in 7 days; no completed sale for 3 business days (or never);
an adjustment of 5 pcs or more in 7 days; an active outlet never counted. Each flag names who or
what, the value and what it was compared with.

### A76. The dashboard reads daily fact tables kept by triggers
`sales_daily_orders` and `sales_daily_lines` (migration 0006) hold completed sales per business
date, outlet, BA and SKU. Triggers on `sales_orders` and `sales_order_lines` keep them in step in
the same transaction (insert, and the void status change), so a direct insert or a future import
cannot leave them behind; a test compares them with the sales tables after inserts and a void.
Returns are not in the facts (few rows, counted by their approval date). This is what brought a
30 day overview on 250.000 sales from about 900 ms to under 50 ms (`docs/PERFORMANCE.md`).

### A77. Charts are drawn with SVG and the design tokens, no chart library
The trend, bars and heatmap are small components in `src/components/charts`, each with a text
alternative and a table or list next to it. Recharts (listed in the original stack) would have
added about 100 KB for no feature we use. Change: swap the component, the data shape stays.

### A78. The weekday and hour heatmap counts sales only
Orders and net sales by the Jakarta weekday and hour of `occurred_at` (08.00 to 21.00 shown).
Returns are not placed on it, because a return has no hour of sale. Note on the screen.

### A79. Sell-through and days of cover use the stock at the end of the period
On hand at the end is the balance now minus the movements created after that instant; days of
cover divides it by the units sold in the 14 business days that end on the period's last day. A
SKU with no sales in the window has infinite cover (shown as "tak terhingga"). The demo history
stamps its ledger rows with the simulated time (movements accept an optional time), so these
numbers are meaningful on the demo data too.

### A80. Exports
Streamed in batches of 2.000 rows (CSV and XLSX), so memory stays flat. CSV has a byte order mark so
Excel reads accents, and a cell that starts with `=`, `+`, `-` or `@` gets a leading quote so it
cannot run as a formula. Limited to 10 downloads per minute per user and every download is
written to the audit log. Targets and promotion performance are small and built in memory.

### A81. Promotion conflicts are warnings, never blocks
Saving returns a warning for another active promotion that can apply to the same sale (periods,
weekdays, outlets and SKUs overlap) when both are exclusive and either have the same priority, or
the same type. The engine's tie rule (priority, then age) still decides the outcome; the warning
tells the supervisor it depends on age. A draft tried in the simulator counts as the newest.

### A82. Seed history and the load dataset
`pnpm db:seed` now also builds 60 days of history through the real services with a simulated
clock and a seeded generator (about 2 minutes; `--no-history` skips it, the end to end tests use
the base seed only). The last two outlets stay uncounted and a few requests stay pending. The
load dataset (`pnpm db:seed:load`) is a separate database, `uriage_load`, built with set based
SQL: 250.000 sales and 1.000.000 lines, a consistent ledger, reconciled to zero drift.

### A83. The sales browser corrects for any outlet, as the supervisor
A backdated correction is created by the supervisor (4.4) and is not credited to a BA's target
(A69). The business name setting is stored and audited; the screens still show "Uriage Sales".
