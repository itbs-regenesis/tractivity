# Data model

PostgreSQL 18. Schema in `src/server/db/schema/*.ts` (Drizzle), migrations in `drizzle/`.
Primary keys are UUIDv7 generated in the application (`src/server/db/ids.ts`). Money is integer
rupiah in `bigint`. Times are `timestamptz` (UTC); business days, weeks and months are
Asia/Jakarta (`src/domain/dates.ts`). Names are `snake_case`. The database carries the business
rules as CHECK constraints, so they hold even if application code is wrong.

## Tables

```
users ──< sessions
  │
  ├──< outlet_sessions >── outlets ──< receipt_counters
  │                          │
  │                          ├──< stock_balances >── products ──< outlet_prices (per outlet)
  │                          ├──< stock_movements >──┘
  │                          ├──< stock_opening_counts
  │                          └──< stock_requests ──< stock_request_items
  │
  ├──< sales_orders ──< sales_order_lines >── products
  │         └──< order_promotions >── promotions ──< promotion_outlets
  │                                        └──< promotion_products
  ├──< sales_targets ──< sales_target_items >── products
  ├──< notifications     ├──< push_subscriptions     ├──< audit_log     └──< app_settings
```

| Table | Purpose | Notes |
|---|---|---|
| `users` | Staff: BA (`sales`) and supervisors (`spv`) | username lowercase, unique; no customer data |
| `sessions` | Signed in devices | only the SHA-256 of the token is stored |
| `outlets` | Guardian outlets | `stock_initialized_at` and `initialized_by` are set together or not at all |
| `outlet_sessions` | Where a BA works now | partial unique index: at most one open session per user |
| `products` | The 31 SKUs | unique `sku_code`; unique nullable `barcode` |
| `outlet_prices` | Per outlet price override | exclusion constraint: ranges never overlap for one outlet and product |
| `promotions`, `promotion_outlets`, `promotion_products` | Promotion definitions | `params` is a JSON object; weekdays are ISO 1 to 7 |
| `sales_orders` | A consumer sale | unique `receipt_no` and `(created_by, client_uuid)`; immutable except void |
| `sales_order_lines` | Lines with SKU, name and price snapshots | append only; amounts are checked arithmetic |
| `order_promotions` | Flat per promotion amounts | append only; for analytics |
| `receipt_counters` | Receipt sequence per outlet per business day | bumped in the sale transaction |
| `stock_movements` | THE LEDGER | append only |
| `stock_balances` | Projection of the ledger | `qty_on_hand >= 0`; equals the sum of movements |
| `stock_opening_counts` | Counted quantity at initialization, including zeros | primary key makes opening a SKU a one time action |
| `stock_requests`, `stock_request_items` | Restock, adjustment, void, return requests | `refund_amount` on return items |
| `sales_targets`, `sales_target_items` | Monthly targets per BA | `year_month` is `YYYY-MM` |
| `notifications`, `push_subscriptions` | In app inbox and Web Push | |
| `audit_log` | Who did what, when | append only; `at` is the creation time |
| `app_settings` | Operator settings | defaults inserted by migration 0004 |

Beyond the list in the spec (ASSUMPTIONS A30): `stock_opening_counts`, `stock_request_items.refund_amount`,
and a few indexes and checks described below. Every table has `created_at` except `audit_log`,
whose `at` column is its creation time. `stock_balances` and `app_settings` also keep `updated_at`.

### login_attempts (migration 0005)
One row per failed or successful sign in try (username, address, time). Drives the throttle in
A41. The app role may insert and select; old rows are removed by the application.

### sales_daily_orders and sales_daily_lines (migration 0006)
Derived, aggregated per business date, outlet and BA (and SKU for the lines), completed sales
only. Maintained by triggers on `sales_orders` and `sales_order_lines`. They exist so the
dashboard does not scan a million lines; never written by application code.

## Invariants the database enforces

| Rule (spec) | How |
|---|---|
| Ledger is append only (4.2) | App role has only INSERT and SELECT; triggers raise on UPDATE, DELETE and TRUNCATE (also for the owner) |
| Stock never negative (4.2) | `stock_balances_nonnegative_chk`; the service refuses first with `STOCK_INSUFFICIENT` |
| Movement makes sense for its type | `stock_movements_direction_chk`: opening, restock_in, return_in, void_sale add; sale and gift_out remove; adjustment either way; never zero |
| Adjustments say why | `stock_movements_adjustment_reason_chk` |
| `qty_on_hand = SUM(qty_delta)` | Maintained by the ledger service in one transaction; `pnpm db:reconcile` and the property tests verify it |
| A sale is immutable (4.4) | Trigger `sales_orders_immutable` allows only completed to voided; lines and order promotions are append only; app role cannot delete sales |
| Money adds up | `sales_orders_amounts_chk`, `sales_order_lines_amounts_chk`: grand = gross - discount, subtotal = price x qty, total = subtotal - discounts, discounts never exceed the subtotal, gifts cost 0 |
| Voided means who, when, why | `sales_orders_void_chk` |
| Backdated sales say why | `sales_orders_backdated_chk` |
| Idempotent sales (4.4) | unique `(created_by, client_uuid)` |
| Price ranges never overlap | `outlet_prices_no_overlap` (GiST exclusion, needs `btree_gist`) |
| One open outlet session per user (4.9) | partial unique index |
| Opening a SKU is a one time action (4.3) | primary key of `stock_opening_counts` |
| Request decisions are recorded | `stock_requests_decision_chk`, `_received_chk`, `_rejection_chk` |
| One target per BA per month (4.8) | unique `(user_id, year_month)` |

Closed value sets (roles, statuses, promotion types, movement types, ...) are stored as `text`
with a CHECK built from the constants in `src/domain/enums.ts` and `src/domain/ledger.ts`, so
adding a value is an ordinary migration (ASSUMPTIONS A28).

## Roles and privileges

| Role | Used by | Can |
|---|---|---|
| `uriage_migrator` | `pnpm db:migrate`, the migrate step on deploy | Owns the schema; DDL |
| `uriage_app` | The running app | SELECT, INSERT, UPDATE, DELETE on ordinary tables; INSERT and SELECT only on `stock_movements`, `audit_log`, `sales_order_lines`, `order_promotions`, `stock_opening_counts`; UPDATE (void only) but no DELETE on `sales_orders`; no DDL, no TRUNCATE |

Roles are created by `docker/db/init/01-roles.sh`; schema level grants by
`docker/db/init/schema-bootstrap.psql` (the same file `pnpm db:reset` and the test containers
use); table level restrictions by migration 0002.

## Migrations

| File | Contents |
|---|---|
| `0000_schema.sql` | Generated by drizzle-kit from the TypeScript schema: tables, keys, indexes, CHECKs |
| `0001_constraints_and_triggers.sql` | `btree_gist`, the price exclusion constraint, append only and sale immutability triggers |
| `0002_privileges.sql` | Narrows the app role; lets it read the migration history |
| `0003_comments.sql` | `COMMENT ON` for tables and key columns (visible with `\d+`) |
| `0004_default_settings.sql` | Default `app_settings` |

`pnpm db:generate` creates the next migration from schema changes; hand written SQL goes in a
`--custom` migration. Migrations are applied by `pnpm db:migrate` as the migrator role, are safe
to run repeatedly, and upgrade a database that is a few migrations behind (tested).

## Partitioning path (not implemented)

`stock_movements` and `sales_order_lines` are the big tables. Both are time keyed (`created_at`
or via the order) and indexed so that a later move to monthly range partitioning, plus a read
replica for dashboards, needs no redesign. Not done now: no measured need (section 11).
