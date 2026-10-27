# Data model

PostgreSQL 18, schema in `src/server/db/schema/*.ts` (Drizzle, snake_case columns), migrations in
`drizzle/` (generated SQL plus two hand written files). Time is stored as `timestamptz` (UTC);
business days are `date` columns computed in Asia/Jakarta. Primary keys are UUIDv7 made in the app.
Rows created by `pnpm seed:dummy` carry `is_dummy = true`.

## Tables

| Table | Holds | Key points |
|---|---|---|
| `users` | Manager, SPV, BA accounts | `role`, argon2id `password_hash`, `must_change_password`, `totp_secret_enc` (AES-256-GCM sealed with `APP_SECRET`), `totp_last_step` (a code is accepted once), no physical delete |
| `recovery_codes` | 8 one time 2FA codes per account | Only the SHA-256 hash is stored |
| `sessions` | Signed in devices | Only the token hash; idle and absolute expiry, `revoked_at` |
| `login_attempts` | Failed and successful sign ins | Drives the lockout per username and per address |
| `regions`, `outlets` | Organisation | An outlet belongs to one region; optional opening hours; names unique ignoring case (D10) |
| `ba_regions` | BA to region | A BA has one region (primary key `ba_id`); only a BA may have one (trigger) |
| `products` | The 31 SKUs | `range`, `name`, `channel`, `rrp_idr` (reference only), `barcode_ean` and `serial_unique` (stored, unused), `is_active` |
| `shifts` | One work day of one BA at one outlet | Unique `(ba_id, business_date)` and `(outlet_id, business_date)`; `status` OPEN or CLOSED; `client_uuid` for idempotency; never deleted, never moves to another BA, outlet or day |
| `stock_counts` | Opening (`BUKA`) and closing (`TUTUP`) count per shift and product | Primary key `(shift_id, kind, product_id)`; never deleted |
| `sales` | One customer purchase | Unique `client_uuid` (a retry returns the first result); `server_time` (authoritative), `client_time`, `occurred_at`, `business_date`; immutable except `voided_at`, `voided_by`, `void_reason` (trigger); `corrected_from` for a Manager correction |
| `sale_items` | Lines of a sale | Append only; `qty > 0`; `serial` reserved for later verification |
| `kpi_definitions` | KPI versions | `series_id` groups versions; `valid_from` inclusive, `valid_to` exclusive and null while open; versions of one series never overlap (exclusion constraint) |
| `targets` | Target versions | Scope ALL, OUTLET, BA or BA_OUTLET; `weight`, `cap_pct`, `proportional`; optional date range; same version rule |
| `non_working_days` | Days off per BA | Unique `(ba_id, business_date)` |
| `guardian_reports`, `guardian_report_rows` | An uploaded Guardian monthly report | The raw sheet is kept as a jsonb grid until finalized; `status` UPLOADED, MAPPED, FINAL, REPLACED |
| `name_aliases`, `import_templates` | Confirmed outlet and product names, saved column mappings | Reused every month |
| `reconciliation_results` | Per outlet, product, BA and month: claimed, Guardian, verified, difference, status | `verified = min(claimed, guardian)`; status SESUAI, MELEBIHI, TIDAK_ADA_DI_LAPORAN |
| `anomaly_flags` | Things worth a look | `kind`, `detail` (json), `status` BARU, DILIHAT, ABAIKAN; `dedupe_key` keeps recomputation idempotent; a flag whose cause is fixed resolves itself |
| `app_settings` | Thresholds and limits | Key and value; defaults live in code (`src/domain/settings.ts`) |
| `audit_log` | Every change: who, what, before, after, reason, address, request id | Append only |

## Rules the database enforces

- **Append only:** `audit_log` and `sale_items` reject UPDATE, DELETE and TRUNCATE (privilege removed
  from the application role in `0002_privileges.sql`, and triggers as a second layer).
- **A sale only changes by being voided**, once, with its three void fields together (trigger and
  CHECK). Shifts and stock counts are never deleted.
- **One BA per outlet per day, one shift per BA per day** (unique indexes), so two tablets cannot
  both open the same outlet.
- **Versions never overlap** (`btree_gist` exclusion constraints), so there is always at most one
  KPI and one target version for a series on any date.
- **No physical delete for the application role** on users, regions, outlets, products, shifts,
  stock counts, sales, KPIs, targets, anomaly flags, Guardian reports and settings. Accounts and
  master data are deactivated instead. Only `ba_regions` may be deleted (a BA changing region).
- The demo data purge (`pnpm purge:dummy`) runs as the schema owner and announces itself to the
  triggers with `app.allow_purge`; the application role cannot do that (it has no DELETE).

## Roles

| Role | Used by | May |
|---|---|---|
| `uriage_app` | The running app | Read and write data, within the limits above. No DDL |
| `uriage_migrator` | Migrations, backups | Owns the schema; used by the one shot migrate step and `pg_dump` |

## Time

`sales.occurred_at` is the event time: the device time when it lies between 24 hours ago and 10
minutes ahead of the server, otherwise the server time (D11). `business_date` comes from it in
Asia/Jakarta (UTC+7, no daylight saving). A difference of more than 30 minutes between device and
server time raises the "sinkron tertunda" flag. Weeks start on Monday; month and week boundaries
follow Asia/Jakarta (tested at 23:59:59, 00:00:01 and across the UTC date line).
