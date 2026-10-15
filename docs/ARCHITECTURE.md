# Architecture

Status after Phase 1. Sections for the database, ledger, auth, promo engine and realtime are
filled in by the phases that build them; what exists today is described as it is.

## Shape

One Next.js app running as a long lived Node server (`output: 'standalone'`) in Docker, in front
of one PostgreSQL database. No serverless, no message broker, no third party service.

```
Android phone (PWA)  --HTTPS-->  Caddy (TLS, headers)  -->  Next.js app  -->  PostgreSQL 18
        |                                                       |
   service worker                                    proxy.ts: request id + nonce CSP
   (build assets, offline page)                      route handlers -> services -> DB
```

## Layers (`src/`)

| Folder | Role | Rule |
|---|---|---|
| `domain/` | Pure business logic: promo engine, rounding, targets, ledger rules, analytics | No framework imports, no I/O, near 100% unit tested |
| `server/` | Use cases (services), repositories, policies, config, logger, security helpers | Services own transactions and write audit records |
| `app/api/v1/` | Thin HTTP adapters | Authenticate, authorize, validate with Zod, call a service, map errors. No business logic |
| `app/ba/`, `app/spv/` | Role specific UI | URL prefixes (route groups would collide on `/`) |
| `components/` | `ui/` (shadcn kit), `app-shell/`, `states/` | Text comes from the i18n dictionary |
| `lib/` | Shared pure helpers: i18n, theme, brand, utils | |
| `styles/` | `tokens.css` (single place for a rebrand), `globals.css` | |

Present in Phase 0: `server/config.ts` (typed environment, fail fast), `server/logger.ts`,
`server/db/client.ts` (pool and ping), `server/security/csp.ts`, `server/theme.ts`, `proxy.ts`,
`instrumentation.ts`, the two shells, the health endpoints, the service worker.

## Request path

1. `src/proxy.ts` runs for every page and API request (static assets and the worker are skipped).
   It keeps a well formed `x-request-id` or mints one, creates a fresh nonce, and sets the
   `Content-Security-Policy` on the request (so Next can stamp its scripts) and the response.
2. Because every response carries a unique nonce, pages are rendered per request (dynamic).
   That is acceptable for an authenticated app and is the documented Next.js approach.
3. Route handlers and server components read `x-request-id` and `x-nonce` from the request.
4. (Phase 2) A shared guard verifies the session and, for state changing calls, the `Origin` and
   `Host` headers and a required custom header, before any handler code runs.

## Database and ledger (Phase 1)

- Schema, constraints and privileges: `docs/DATA_MODEL.md`. Decisions: ADR 0004 (ledger) and
  ADR 0005 (roles and migrations).
- `src/domain` (pure): `money` (integer rupiah, half up rounding, basis points, largest
  remainder), `dates` (Asia/Jakarta business date, month and week), `ledger` (movement rules,
  lock order), `receipt` (number format), `errors` (typed codes), `enums`.
- `src/server/db`: `schema/` (Drizzle tables), `client.ts` (pool, `Db` and `Tx` types),
  `migrate.ts` and `migration-status.ts` (used by `db:migrate` and `/api/ready`), `ids.ts`.
- `src/server/ledger`: `recordMovements` (the only way stock changes; needs a transaction)
  and `reconcile` (the invariant check behind `pnpm db:reconcile`).
- `src/server/sales/receipt.ts`: `nextReceiptNo`, called last in the sale transaction.
- Rule of thumb for services (from Phase 2): open one `db.transaction`, do the work, record
  movements near the end (their row locks last until commit), write the audit record, commit.

## Configuration

`src/server/config.ts` validates the environment with Zod and throws one `ConfigError` listing
every problem without echoing values. `instrumentation.ts` calls it when the server starts, so a
broken deployment never becomes "healthy". During `next build` it is skipped. Secrets can come
from Docker secrets using the `NAME_FILE` convention.

## Health

- `GET /api/health`: liveness. Never touches the database.
- `GET /api/ready`: readiness. 200 only when the database answers within 2 s AND its migration
  history matches this build (`current`). `pending`, `ahead` and `unknown` are 503.

## PWA

Installable (manifest and generated icons from `BRAND` tokens). The service worker
(`src/app/sw.ts`, served by `app/serwist/[path]/route.ts` with `Service-Worker-Allowed: /`)
precaches build assets only; page documents are network only with an offline fallback page.
See ADR 0002 and ASSUMPTIONS A13.

## Testing

- Unit (Vitest): tokens contrast, config, CSP, logger redaction, rules guard, brand sync.
- End to end (Playwright, Pixel 7 and Desktop Chrome) against the production standalone
  server: shells, navigation, theme persistence, axe in both themes, CSP wiring, manifest,
  service worker scope, offline fallback, cache contents.
- Integration (Vitest, Testcontainers, real PostgreSQL 18 with the production role bootstrap):
  migrations from empty and from a previous schema, every constraint, both append only layers,
  the last unit race, deadlock avoidance, a model based property test of the ledger, receipt
  numbering under concurrency, reconcile drift detection.

## Authentication and the API layer (Phase 2)

- `src/server/auth`: sessions, sign in with throttle, account changes, `getCurrentUser`.
- `src/server/http`: every `/api/v1` handler is wrapped by `route()` (`api.ts`). It declares who
  may call (`access`), validates body, query and params with Zod, applies the CSRF guard
  (Origin, Host and `x-requested-with`) on writes, the rate limiter, and returns the standard
  error body. Each wrapped handler registers its spec in `registry.ts`, which feeds both the
  authorization matrix test (every route, anonymous, BA, supervisor, another BA's data) and
  `docs/openapi.json` (`pnpm docs:openapi`, checked for drift by a unit test).
- `src/server/services`: business logic (outlets, outlet sessions, products, importer, users,
  prices, search) called by routes; routes hold no SQL.
- Pages call the API through `src/lib/api-client.ts` and show Indonesian messages mapped from the
  stable error codes (`src/lib/i18n/errors.ts`).
- See ADR 0006 for the decisions.

## Stock, selling and the promotion engine (Phase 3)

- `src/domain/promo`: the pure engine (docs/PROMO_ENGINE.md); `src/domain/sale-rules.ts`: the
  48 hour window and the void window.
- `src/server/services/sales.ts`: `createSale` (idempotent, server authoritative pricing,
  `PRICE_CHANGED`), `voidSale`, `listSales`, `getSale`. `stock.ts`: stock list, the one time opening
  count, single SKU opening. `promotions.ts`: loads promotions into the engine's shape.
  `catalog.ts`: what the sell screen needs in one call.
- The transaction order and locks are in ADR 0007.
- Screens: `/ba/jual`, `/ba/stok` (with the opening wizard), `/ba/riwayat`. The sell screen prices
  the cart in the browser with the same engine and the server confirms on save.

## Requests and notifications (Phase 4)

- `src/server/services/requests.ts`: create, approve, reject, cancel and receive for the four
  request types; every decision locks the request row first, so two decisions cannot both win.
  `direct-entry.ts`: supervisor direct entry. `notifications.ts`: the inbox.
- Approving posts through the same ledger as a sale: `adjustment`, `return_in`, `restock_in`
  (at "Terima barang") or the void of the sale (`voidSaleTx`).
- `src/domain/returns.ts`: refund arithmetic on cumulative units.
- Screens: BA `/ba/permintaan`, `/ba/notifikasi`, request buttons in the history detail; supervisor
  `/spv/persetujuan`, `/spv/stok`, `/spv/notifikasi`. The bell is in both top bars.

## Targets and the BA home (Phase 5)

- `src/domain/targets.ts`: pace and milestones, integer only (basis points).
- `src/server/services/targets.ts`: achievement from sales and approved returns (three
  aggregate queries), the bulk save, copy from another month, milestone notifications.
  `home.ts`: the BA home in one call.
- Screens: the BA home (`/ba`: rings, pace text, SKUs to push, low stock, requests, WhatsApp)
  and the supervisor grid (`/spv/target`).
- The attainment numbers are checked against an independent SQL statement and a hand computed
  model in `tests/integration/targets.test.ts`, including month boundaries at 23:59:59 and
  00:00:01 Jakarta time and returns approved in another month.

## Dashboard, analytics and management (Phase 6)

- `src/domain/analytics.ts`: the definitions of 4.10 as integer functions (average basket,
  discount ratio, sell-through, days of cover, restock suggestion).
- `src/server/services/analytics.ts`: everything the dashboard reads. Sales come from the daily
  fact tables (migration 0006, ADR 0008), returns from the requests; one pass serves the KPIs,
  the trend and every breakdown. Anomalies, positions and the live feed read the live tables.
- `promotion-admin.ts`: promotion CRUD with parameter validation, overlap warnings and the
  simulator (the real engine, nothing saved). `exports.ts`: streamed CSV and XLSX.
  `admin.ts`: audit log viewer and settings.
- Screens: `/spv` (dashboard), `/spv/analitik`, `/spv/stok` (matrix, suggestions, ledger,
  per outlet), `/spv/penjualan`, `/spv/promo`, `/spv/audit`, `/spv/pengaturan`, `/spv/laporan`
  (print).
- Performance on 250.000 sales and 1.000.000 lines: `docs/PERFORMANCE.md`.

## Not built yet

Selling and
the promotion engine (Phase 3), requests and approvals (Phase 4), targets (Phase 5), analytics,
realtime, push, offline outbox, exports and deployment (later phases).
