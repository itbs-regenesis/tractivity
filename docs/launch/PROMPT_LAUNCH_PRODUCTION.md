# PROMPT: Production Launch of Tractivity (data history import, dummy purge, live hardening)

You are working in the Tractivity repository. Read `CLAUDE.md`, `docs/SPEC.md`, `docs/DECISIONS.md`, `docs/DATA_MODEL.md` and `docs/DEPLOY_CEPAT.md` first. Where this prompt and the SPEC disagree about a business rule, stop and report instead of guessing.

## 0. Context and goal

Tractivity goes live for SPV and Manager on 2026-11-23. BAs start in early December 2026. This is a **live launch, not QA and not a pilot test**. Three things must happen, in this order:

1. Remove every demo and QA row (the repository already has `pnpm seed:production`, decision D137).
2. Load the real history that the Manager supplied (two Google Form exports, see section 3).
3. Make the installation safe to run as a live system.

The owner (Agastya) runs commands on the production server himself. You cannot reach the server. You deliver: code, tests, a dry-run report, and a runbook. Never run anything against a production database. Work on a branch `launch-production`. Do not merge to `main` and do not deploy.

Hard rules:
- Formal, professional English in code comments and documentation. UI text, if any, is formal Indonesian.
- No em dashes and no en dashes anywhere (code, comments, docs, commit messages).
- Never read or print `.env`, `secrets/*`, `akun-*.csv` or any password. Do not copy credentials into any file.
- Real data files stay out of git. Add `/data-history/` and `/data/Data History/` to `.gitignore` if missing.
- Every phase ends with `pnpm quality` green. Do not weaken or delete tests.
- Nothing may be deleted physically except through the existing `purgeDummy` path. History import only inserts.
- Keep a running log in `docs/launch/PROGRESS_LAUNCH.md` and finish with the final report (section 8).

## 1. Inputs

| File | Content |
|---|---|
| `data/Data History/Report Harian Dermo Advisor (Responses).xlsx` | Daily BA report, sheet "Form responses 1", 54 rows, columns A to AN |
| `data/Data History/Report Harian Visit Spv.(Responses).xlsx` | SPV store visit, sheet "Form responses 1", 33 rows |
| `data-history/prep/peta_outlet.csv`, `peta_ba.csv`, `peta_produk.csv` | Mapping from form names to master data. Rows with `keyakinan = HIGH` are accepted. Rows with `CONFIRM` are accepted only when `keputusan_anda` is filled. Otherwise skip and report |
| `data-history/prep/da_normalisasi.csv`, `spv_normalisasi.csv` | An analysis already done by hand. Treat as a reference and a test oracle, not as the import source. Your importer reads the xlsx files |

Read `docs/launch/DATA_HISTORY_TEMUAN.md` before you start. It lists the data quality findings and the decisions already made.

## 2. Phase L0: preflight

1. `git status`; note that `src/app/login/page.tsx` has an uncommitted change. Report it, do not discard it.
2. Create the branch. Run `pnpm quality` and record the baseline.
3. Read `scripts/seed-production.ts`, `src/server/seed/purge.ts`, `scripts/pilot-init.ts`, `scripts/pilot-update.ts`. Confirm that `purgeDummy` removes every table that carries `is_dummy`, including children added in Revision 4 to 7 (scorecards, scorecard photos, stock visits, stock movements, traffic reports, store variable values, push subscriptions of dummy users, notification logs). Add missing tables with tests if any are not covered. Report what you find.

## 3. Phase L1: history importer

Create `src/domain/history/` (pure parsing and normalisation, no I/O, unit tested) and `scripts/import-history.ts` (I/O and database). Package script: `"history:import": "tsx --env-file-if-exists=.env scripts/import-history.ts"`.

CLI:
```
pnpm history:import -- --da "<file>" --spv "<file>" --maps data-history/prep --manager <username> [--apply] [--report-out data-history/report-history.md]
```
Default is a dry run that writes nothing and prints and saves a complete report. `--apply` performs the import in one transaction per entity group, through the application role (`DATABASE_URL`). It must refuse to run if `NODE_ENV` or the database name indicates anything other than the intended database, and it must refuse when the database still holds demo rows (the same guard as `pilot:init`).

### 3.1 Dermo Advisor file (BA daily report)

Column map (zero based): 0 timestamp, 1 DA name, 2 attendance ("Masuk kerja" or "OFF - Sakit / Libur / izin"), 3 store, 4 traffic, 5 approached, 6 Uriage transactions, 7 to 20 sold per product (14 products), 21 to 34 closing stock per product (14 products), 35 stock out note, 36 competitor activity, 37 shift, 38 absence reason, 39 date typed by the BA. Resolve columns by header text, not by position, and fail with a clear error if a header is missing.

Rules (all rules must be unit tested with the real quirks):
1. Skip rows with no DA name. Count them in the report.
2. **Work date.** Prefer column 39 when it lies between 14 days before and 1 day after the timestamp date. If column 39 has month < 11 and day <= 12 and swapping day and month produces a date in that window, use the swapped date (`2026-06-11` becomes `2026-11-06`) and flag `TANGGAL_DITUKAR`. Otherwise use the timestamp date in Asia/Jakarta and flag `TANGGAL_TIDAK_WAJAR`.
3. **Attendance.** OFF rows create a `non_working_days` row (reason from column 38, for example "Sakit" or "Libur", with the note "Import history") unless one exists. OFF rows never create a shift, even when a store is filled in. Report such rows (`LIBUR_TAPI_ADA_TOKO`).
4. **Collisions.** Unique keys are `(ba_id, business_date)` and `(outlet_id, business_date)` on shifts. If two Masuk rows resolve to the same BA and date, keep the one with the later timestamp, record the other as `DIGANTIKAN` in the report. A Masuk row and an OFF row for the same BA and date: Masuk wins and the OFF row is reported as a conflict.
5. **Shift.** Status CLOSED. `work_shift` from column 37 (Pagi, Siang; Middle if present). `opened_at` and `closed_at` are built in Asia/Jakarta from the shift window (Pagi 08:00 to 17:00, Middle 11:00 to 20:00, Siang 14:00 to 22:00). If a shift value is missing, use null for `work_shift` and 09:00 to 18:00.
6. **Products.** Map the 14 form products with `peta_produk.csv`. Unmapped products are ignored and reported. Never invent rows for the other 17 SKUs.
7. **Closing stock (`TUTUP`).** Write counts only for mapped products. If every mapped closing value in the row is blank or zero, write no stock counts for that shift and flag `STOK_TIDAK_DAPAT_DIPASTIKAN`. A cell with two numbers (for example "3, 10") is skipped and flagged `SEL_AMBIGU`.
8. **Opening stock (`BUKA`).** Only when closing stock was written: opening = closing + units sold for that product on that day (assumes no restock), flagged in the audit detail as `derived`.
9. **Sales.** If the row has total sold units greater than zero, create exactly one sale per shift: one item per product with qty > 0 (qty between 1 and 1000 by the table check), customer record with status `declined`, `created_by` the importing Manager or Superadmin account, `ba_id` the BA, `occurred_at` inside the shift window (midday of the window), `client_time` null, `client_uuid` deterministic (UUID v5 from `history:da:<timestamp>:<name>`). Do not create more sales from the reported transaction count: the count exceeds the units on 15 rows and cannot be reconstructed. Report the mismatch per row (`TRANSAKSI_LEBIH_BANYAK_DARI_UNIT`).
10. **Data Traffic.** One `traffic_reports` row per shift (revision 1). Visitors from column 4 only if numeric (otherwise null and the text goes to the note), approached from column 5. Keep fields the form does not have as null where the schema allows; if a column is not nullable, stop and report which one and propose the smallest safe default. Free text from columns 35 and 36 into the existing note columns. Derive `competitor_tags` only when the text unambiguously names one of the known brands and one of the known activity types; otherwise leave tags empty. `late` is true when the timestamp date is later than the work date. `recorded_by` is the importing account.
11. **Idempotency.** Re-running must insert nothing new. Use deterministic ids or `client_uuid` and the unique constraints. Prove it with a test that runs the import twice.
12. **Audit.** One `audit_log` entry per shift group (shift, counts, sale, traffic) with action `history.import`, a batch id, the source file name and the source row number, and one summary entry per run. No customer data exists, so none is logged.
13. **No side effects.** The import must not send push notifications, must not create notification log rows, and must not trigger realtime updates. Verify how `src/server/services/notifications.ts` is triggered and bypass it by calling lower level repositories or an explicit `suppressNotifications` option, with a test.

### 3.2 SPV file (store visits)

Columns by header text: timestamp, store, weekday, six Yes or No checks (planogram, header logo, hero product at eye level, price tag, tester, complete stock), stock per product (14), planogram photo link, planogram note, promotion Yes or No, promotion photo link, promotion note, traffic weekday estimate, traffic weekend estimate, store tier (Tier AA, A, B), monthly sales for LRP, BIODERMA, CETHAPIL (CETAPHIL), LABORE, ERHA.

1. Each row becomes a **scorecard** for the mapped outlet, authored by the active SPV account (`--spv <username>`), `captured_at` the form timestamp, `recorded_at` the import time, `late` true. Use the existing default scorecard fields in `src/domain/scorecard.ts` and the current field snapshot mechanism so the record is self describing. Compute `yes_count` and `yes_total` with the existing domain function, do not hand roll it.
2. The photo requirement (one planogram photo) cannot be met. Import with `photo_count` 0 and put the Google Drive links in the text note fields, prefixed "Tautan foto (history)". Do not attempt to download anything. If the scorecard service enforces the photo rule, bypass it only inside the importer through the repository layer and document it in the audit detail.
3. Competitor monthly sales go to the existing MATRIX field in the existing format. Keep the text as typed when it is not numeric.
4. Each row also becomes a **store visit** (`stock_visits` and `stock_visit_items`) with the 14 mapped stock counts. A cell with two numbers is skipped and flagged. `restock_advised` false, `low_level` as the app computes it. Same timestamps and lateness as above.
5. Store tier: create (if missing) a manual store variable "Tier toko (history)" and write one value per outlet (the newest visit wins). Choose the variable kind after reading `store_variables` in `src/server/db/schema/store.ts`. If only numeric kinds exist, store AA = 3, A = 2, B = 1 and document the legend in the variable description. Do not create classification rules or classes. The Manager does that.
6. Idempotent and audited exactly as in 3.1, deterministic ids from `history:spv:<timestamp>:<store>`.
7. If the outlet mapping for a row is missing or `CONFIRM` without a decision, skip the row and report it.

### 3.3 Anomalies after import

Imported days must not create noise. After `--apply`, run the anomaly recomputation and then mark every flag whose business date is earlier than the go live date (`--go-live 2026-11-23`) as `ABAIKAN` with the note "Data history, bukan temuan lapangan". Do this inside the importer in the same run, using the existing service so audit entries are written. No notification may be sent. Add a test.

### 3.4 Dry run report

The report (`--report-out`, markdown, Indonesian headings) must list: counts by entity that would be created, per source row the outcome (imported, skipped, superseded, conflict) with the flags, the mapping table that was used, the rows that need an owner decision, and the totals the Manager can cross check (units per BA per day, units per product). Include a final section "Perlu keputusan pemilik". Mask nothing that is not personal data. There is no personal customer data in these files.

### 3.5 Tests

Unit tests on the domain module with fixtures that reproduce each quirk: swapped day and month, duplicate BA and date, OFF with store, all zero stock, two number cell, non numeric traffic, empty row. Integration test on the real schema: import twice and assert no duplicates, assert constraints hold, assert no notification rows, assert the anomaly flags before the go live date are `ABAIKAN`, assert `purgeDummy` does not touch imported rows (they are not dummy). Use small synthetic xlsx fixtures built in the test, never the real files.

## 4. Phase L2: effect of partial stock on the app

The history writes closing stock for 14 of 31 SKUs and nothing for some days. Read `src/server/services/store-stock.ts` and the realtime stock domain code. Establish and report, with a test or a manual trace, how a shift with a partial count affects: estimated stock per outlet, status Habis, Menipis, Aman, transfer suggestions, the "stock increase" anomaly, and the Kunjungan toko work list warnings. If a missing product row is treated as zero and would produce false "Habis" or false suggestions, fix it with the smallest change (treat a product with no count in the latest shift as "belum dihitung") and add tests. Do not change behaviour for complete counts.

## 5. Phase L3: live hardening

Verify, fix where it is code, and document where it is an operator action. Produce a checklist table in `docs/runbooks/LAUNCH_PRODUCTION.md` with columns Item, Check, Result.

1. Environment: `NODE_ENV=production`, strong `APP_SECRET`, separate `MIGRATOR_DATABASE_URL`, HTTPS only, secure cookies, HSTS, CSP, port 3000 and 5432 not exposed. Use `docker/ops/doctor.sh` and `docs/reports/SECURITY_REPORT.md`.
2. Accounts: after `seed:production`, only real accounts remain. List the roles and counts without printing names or passwords. Confirm at least one Manager and one Superadmin with 2FA enrolled, the SPV renamed from the placeholder, and that all temporary passwords were handed over and forced to change.
3. BA accounts before December: check how `BA belum mulai kerja` notifications and the "day not closed" anomaly treat BA accounts that are inactive or have never opened a day. Propose and, if small, implement the safest way to keep SPV and Manager from daily noise until the BA start date (for example excluding inactive accounts, or an app setting `ba_go_live_date`). Report your options before choosing if the change is larger than about 40 lines.
4. Push notifications: VAPID keys present (`docker/ops/push-keys.sh`), no pilot subscriptions left from dummy users.
5. Backups: daily backup running, one restore test done with `restore-test.sh`, a copy off the server, `.env` stored safely. Add these as explicit checkbox lines in the runbook.
6. Settings: thresholds, 5 minute void window, anomaly thresholds reviewed and written down.
7. Base data: 73 outlets, 31 SKUs, scorecard questions and classification defaults present after `seed:production`.
8. Labels: search the UI and the docs for the words "Pilot", "QA", "contoh" and "dummy" that a live user would see (login page, Bantuan, empty states, exports). List them and fix the ones that are wrong for production. Do not remove QA documents under `docs/`.
9. Monitoring: how the owner will know within minutes that the app is down (existing health endpoint, doctor, simple uptime check). Recommend, do not install.

## 6. Phase L4: runbook

Write `docs/runbooks/LAUNCH_PRODUCTION.md` (formal English, numbered commands the owner pastes on the server, expected output after each, stop conditions, rollback). Order:

1. Freeze: tell users not to enter data. Note the current time.
2. Full backup with `docker/ops/backup.sh`, copy it off the server, run `restore-test.sh` on it.
3. Update the application to the launch build with `docker/ops/update.sh` (it makes its own backup first).
4. `pnpm seed:production` (plan only). Review. Then `-- --apply`.
5. Rename the SPV, confirm Manager and Superadmin accounts and 2FA.
6. `pnpm history:import` dry run, send the report to the Manager for review, fix mapping files, repeat until the report is accepted.
7. `pnpm history:import -- --apply --go-live 2026-11-23`.
8. Verification queries (read only SQL): row counts per table, no `is_dummy` rows, history units per BA equal the report, no `notification_log` rows created by the import, no anomaly flag in status BARU before the go live date.
9. `docker/ops/doctor.sh`. Manager and SPV smoke test with the existing 120 case QA sheet restricted to a short live subset (list the case ids).
10. Open access to Manager and SPV. Keep BA credentials back until the BA start date.
11. Rollback: restore from the backup of step 2 with `restore.sh`, with the exact commands and the data loss implications.

Also add `docs/runbooks/BA_ONBOARDING_DECEMBER.md`: how to activate BA accounts, hand over temporary passwords safely, enable push on tablets, and the first day checklist.

## 7. Constraints on the Manager side data (do not implement, only report)

State in the report that KPI metrics `jumlah_transaksi` and `unit_per_transaksi` are not meaningful for 1 to 22 November because one sale represents a whole day. Recommend that the KPI and target versions start at the go live date so history appears in Penjualan, Ringkasan and Wawasan without affecting Capaian. Verify how the app behaves when no KPI is valid for a period that has sales, and report it.

## 8. Final report

Write `docs/launch/REPORT_LAUNCH.md` in formal English with these sections, complete and honest:
1. What was built (files, scripts, tests) and what was verified how.
2. Dry run result on synthetic fixtures and, if the owner gave you the real files and a local scratch database, on the real files (never on production).
3. Every decision you took where this prompt was silent, with the reason.
4. Every deviation from this prompt and why.
5. Findings from phases L0 to L3 with severity and the fix or the recommendation.
6. Risks that remain for the owner, ranked.
7. The exact list of commands and the order for the production run.
8. Additional recommendations you consider worthwhile, clearly separated from the required work.

Report everything, including what did not work. Do not claim a test passed without running it.
