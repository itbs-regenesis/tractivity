# Launch runbook: from the pilot database to production

Audience: the owner, who pastes these commands on the server. Every step says what to run, what it should print, when to stop and how to go
back. Nothing here is run by the developer against the live database.

Conventions. All commands run on the server, in `~/tractivity`, unless the step says "on your Windows machine".
`dc` is the short name of the compose command; define it once per session:

```bash
cd ~/tractivity
alias dc='docker compose --env-file .env -f docker/compose.yml'
```

If `.env` has `COMPOSE_EXTRA_FILE=...` (a shared Traefik), use the same `-f` files as `docker/ops/lib.sh` does. `docker/ops/*.sh` scripts already do.

## 0. What the launch changes

| Item | Target after the launch |
|---|---|
| Demo and QA data | none |
| Products | exactly the 31 SKUs, each with its Guardian name and our (Regenesis) name |
| Stores | all stores of the coverage list, each with its Guardian name and our name |
| Accounts | 1 Superadmin (`superadmin`); 3 Managers (Andiar Rinanda Agastya, Ari Sulistianti, Dominico Adityo); 1 SPV (Sigit Pratomo); 5 DA (`bobi.sakadewo`, `desi`, `nino`, `sekti`, `syafika.yahya`), switched off until their start date |
| History | the Dermo Advisor form (38 work days, 11 days off, 44 units) and the SPV form (31 visits, each a scorecard and a stock count), 1 to 22 November 2026, entered under `superadmin` |
| Notifications | push is on (R10), nothing is sent about the history |
| KPI | none until the Manager creates them (section 8) |

## 1. Hardening checklist (read it first, tick it after step 15)

| # | Area | Check | How to check | Fix if wrong |
|---|---|---|---|---|
| 1 | Environment | `.env` is mode 600, `APP_URL` is `https://...`, no `CHANGE_ME` left, `TRUSTED_PROXY` matches the front door | `bash docker/ops/doctor.sh` (section Settings) | edit `.env`, then `dc up -d app` |
| 2 | Environment | A copy of `.env` is kept off the server | ask yourself: where is it? | copy it to the password manager |
| 3 | Accounts | exactly the accounts of section 0, the five DA switched off, no `*.admin` test account, no `john.doe` | step 11 table | `pnpm launch:accounts` (step 9), `pnpm seed:production` (step 8) |
| 4 | Accounts | every temporary password was handed over and the credentials file is deleted | `ls ~/secrets` | delete the files |
| 5 | Notifications | push is ON in Sistem, the job runs, a test arrives on one Android and one iPhone | Sistem, Ringkasan, Notifikasi push; `bash docker/ops/push-keys.sh --check`; `docs/runbooks/PUSH_NOTIFICATIONS.md` | that runbook |
| 6 | Backups | a backup less than 26 hours old, one copied off the server, one restore test passed | `bash docker/ops/doctor.sh` (section Backups); step 3 and 4 | `dc exec backup /ops/backup.sh`; `bash docker/ops/restore-test.sh <file>` |
| 7 | Settings | session limits 20 minutes and 12 hours, low stock level, colour thresholds as agreed | Pengaturan (Superadmin) | change them there |
| 8 | Base data | 31 active products, every store has a Regenesis name or is listed as missing, no demo row | step 14 queries | `pnpm master:names` (step 10) |
| 9 | Wording | no "Pilot", "QA", "dummy" or "uji" in what a person reads (the word "Contoh" only labels demo-flagged rows, and none are left) | step 14 query on demo rows | `pnpm seed:production` |
| 10 | Monitoring | `doctor.sh` has no FAIL, disk below 85 percent, the certificate has more than 14 days | `bash docker/ops/doctor.sh` | its own messages |
| 11 | Maintenance switch | `MAINTENANCE` is off again after step 16 | open the site in a private window | `.env`, then `dc up -d app` |

## 2. What to have ready

On your Windows machine:

- the code archive (step 5);
- the history files: `data-history\Report Harian Dermo Advisor.xlsx`, `data-history\Report Harian Visit Spv.xlsx` and the folder `data-history\prep`
  (the mapping CSV files and `master_nama_toko.csv`, `master_nama_produk.csv`). They are real data: they are not in the archive and not in git.

Stop conditions that apply to the whole run: a step that prints an error, a count that differs from "expected", or an application that is not ready.
In that case do not go on; go to section 7 (rollback) or ask.

## 3. The run

### Step 1. Freeze the users

Tell everybody to stop using the app. Then, on the server:

```bash
sed -i 's/^MAINTENANCE=.*/MAINTENANCE=on/' .env || echo 'MAINTENANCE=on' >> .env
dc up -d app
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/login
```

Expected: `503` (the maintenance page). Stop if it prints `200`.

### Step 2. Full backup

```bash
dc exec -T backup bash /ops/backup.sh
ls -lt backups | head -3
```

Expected: a new `tractivity_YYYYMMDD_HHMMSS.dump` with a size above zero.

### Step 3. Copy the backup off the server

On your Windows machine (replace the user and address):

```powershell
scp NAMAUSER@IP-SERVER:~/tractivity/backups/tractivity_YYYYMMDD_HHMMSS.dump C:\backup-tractivity\
```

Expected: the file arrives with the same size. Stop if it does not: the next steps change data.

### Step 4. Restore test (does not touch the live database)

```bash
bash docker/ops/restore-test.sh backups/tractivity_YYYYMMDD_HHMMSS.dump
```

Expected: a table of row counts (users, shifts, sales, sale_items, audit_log) and the last line "Restore test passed. The scratch database is removed." Stop on any error.

### Step 5. Update the application

On your Windows machine, in the project folder (see `docs/DEPLOY_CEPAT.md`, section 4):

```powershell
tar --exclude=node_modules --exclude=.next --exclude=.git --exclude=secrets --exclude=backups `
    --exclude=test-results --exclude=playwright-report --exclude=.env --exclude="*.xlsx" --exclude=data-history `
    -czf ..\tractivity.tgz .
scp ..\tractivity.tgz NAMAUSER@IP-SERVER:~/
```

On the server:

```bash
tar -xzf ~/tractivity.tgz -C ~/tractivity
bash docker/ops/update.sh
```

Expected: the five steps print, the last line is "Updated. The app is ready." (`update.sh` takes its own backup first, builds, migrates through
`0010_revision_8_classification` and restarts; the maintenance switch stays on because it is in `.env`.) Stop if the migration fails: the old version keeps
running; see section 7.

### Step 6. Send the history files

On your Windows machine:

```powershell
scp -r data-history NAMAUSER@IP-SERVER:~/history
```

On the server they live in `~/history` (outside the repository; delete them after step 13). Check:

```bash
ls ~/history ~/history/prep
```

Expected: the two `.xlsx` files and the prep folder with `peta_ba.csv`, `peta_outlet.csv`, `peta_produk.csv`, `master_nama_toko.csv`, `master_nama_produk.csv`.

### Step 7. Push keys (only if Sistem says push is not set up)

```bash
bash docker/ops/push-keys.sh --check
```

Exit status 0 means nothing to do. If it says there are no keys: `bash docker/ops/push-keys.sh --apply`, then `dc up -d app`. Details:
`docs/runbooks/PUSH_NOTIFICATIONS.md`.

### Step 8. Remove the demo and QA data, ensure the base data

Plan first, then apply:

```bash
dc run --rm tools node_modules/.bin/tsx scripts/seed-production.ts
dc run --rm tools node_modules/.bin/tsx scripts/seed-production.ts --apply
```

Expected (plan): the real accounts that stay, then "Demo data to remove: ..." (the `ba.admin`, `spv.admin`, `manager.admin` accounts, `UJI SISTEM`, QA days and scorecards).
Expected (apply): "Removed: ...", "Base data: products created ..., updated ...", "Check: demo rows left 0, active Managers N, active Superadmins N" and
"Ready for production". Stop if "demo rows left" is not 0.

### Step 9. Accounts

Plan, read it, then apply. The first command only shows; it changes nothing:

```bash
mkdir -p ~/secrets && chmod 700 ~/secrets
dc run --rm tools node_modules/.bin/tsx scripts/launch-accounts.ts --adopt super-administrator
```

Expected: lines such as `SPV john.doe (John Doe) becomes sigit.pratomo (Sigit Pratomo)` and
`MANAGER super-administrator (...) becomes andiar.rinanda.agastya (Andiar Rinanda Agastya)`, then "Nothing changed". If it prints "Problems" (more than one SPV, a taken
login, a wrong role) fix that first; nothing was changed. Then:

```bash
dc run --rm -v ~/secrets:/out tools node_modules/.bin/tsx scripts/launch-accounts.ts \
  --adopt super-administrator --deactivate-da --apply --credentials-out /out/akun-launch.csv
```

Expected: the same lines with "became" and "switched off", a final table with 1 SUPERADMIN, 3 MANAGER, 1 SPV and 5 BA (the five BA with `NO` in the active
column), no password in the table. Temporary passwords appear only if an account had to be created; they are in `~/secrets/akun-launch.csv`. Running
the command again prints only "already right". Hand the passwords over, then `rm ~/secrets/akun-launch.csv`.

### Step 10. Our names for stores and products

```bash
dc run --rm -v ~/history/prep:/prep:ro tools node_modules/.bin/tsx scripts/master-names.ts \
  --stores /prep/master_nama_toko.csv --products /prep/master_nama_produk.csv
dc run --rm -v ~/history/prep:/prep:ro tools node_modules/.bin/tsx scripts/master-names.ts \
  --stores /prep/master_nama_toko.csv --products /prep/master_nama_produk.csv --apply
```

Expected: the plan lists duplicates (there should be none), unknown Guardian names (there should be none) and every item that still has no Regenesis name
(these are open items for the owner, not a failure). Stop on duplicates or unknown names.

### Step 11. Check the accounts and stop the app for the import

```bash
dc exec -T db psql -U postgres -d tractivity -c "select role, username, is_active from users where not is_dummy order by role, username;"
dc stop app
```

Expected: the ten accounts of section 0 and nothing else; the five BA with `f`. The import needs the application stopped so that no notification
can be sent while the alerts of the history are being closed.

### Step 12. Check the history (writes nothing)

```bash
dc run --rm -v ~/history:/history tools node_modules/.bin/tsx scripts/import-history.ts \
  --da "/history/Report Harian Dermo Advisor.xlsx" --spv "/history/Report Harian Visit Spv.xlsx" \
  --maps /history/prep --report-out /history/report-history.md
less ~/history/report-history.md
```

Expected in the report: Dermo Advisor "Hari kerja: 38 (total 44 unit terjual), hari libur: 11", rows 7 and 8 (Desi) as LIBUR on 2026-11-06 and 2026-11-07, row 25 as DIGANTIKAN,
no row DILEWATI, the SPV form "Kunjungan: 31". No name is missing. Stop if a name is missing or a count differs.

### Step 13. Apply the history

```bash
dc run --rm -v ~/history:/history tools node_modules/.bin/tsx scripts/import-history.ts \
  --da "/history/Report Harian Dermo Advisor.xlsx" --spv "/history/Report Harian Visit Spv.xlsx" \
  --maps /history/prep --report-out /history/report-history-applied.md --apply --backup-done
```

Expected: "DITERAPKAN", the same counts as the check, and the settling of the alerts ("ignored" findings). It is one transaction: all or nothing, and running it again adds nothing.
Afterwards `rm -r ~/history` (real data).

### Step 14. Start the app and run the verification queries (read only)

```bash
dc up -d app
for q in \
  "select count(*) as products from products where is_active" \
  "select count(*) as stores, count(*) filter (where name = guardian_name) as without_our_name from outlets where is_active" \
  "select (select count(*) from users where is_dummy) as demo_users, (select count(*) from outlets where is_dummy) as demo_outlets, (select count(*) from regions where is_dummy) as demo_regions, (select count(*) from shifts where is_dummy) as demo_shifts" \
  "select count(*) as work_days from shifts" \
  "select count(*) as days_off from non_working_days" \
  "select (select count(*) from scorecards) as scorecards, (select count(*) from stock_visits) as stock_visits" \
  "select count(*) as units from sale_items" \
  "select status, count(*) from anomaly_flags group by status order by status" \
  "select count(*) as notifications from notification_log"; do
  dc exec -T db psql -U postgres -d tractivity -c "$q"
done
```

Expected: 31 products; the number of stores and how many still lack our name; all demo counts 0; 38 work days; 11 days off; 31 scorecards and 31 stock visits; 44 units; every anomaly flag `ABAIKAN` (none `BARU`); `notifications` unchanged from before the import (the history sends
nothing). Stop if a demo count is above 0 or a flag is `BARU`.

### Step 15. Doctor and smoke tests

```bash
bash docker/ops/doctor.sh
```

Expected: no FAIL. Then, while `MAINTENANCE` is still on, set it off and test with two accounts:

```bash
sed -i 's/^MAINTENANCE=.*/MAINTENANCE=off/' .env
dc up -d app
```

- As the Manager: sign in, open Ringkasan, Penjualan (history of 1 to 22 November is there), Klasifikasi, Stok realtime (the 17 SKUs of the form that are not in the stores
  are "belum dihitung", not "Habis"), Data traffic (the aisle count of history reads "Tidak tersedia").
- As the SPV: sign in, open Ekspor data, Aktivitas, Hari libur (read only).
- As the Superadmin: Sistem, Ringkasan, Notifikasi push is "aktif".

Stop if any page fails: set `MAINTENANCE=on` again and go to section 7.

### Step 16. Open access

Delete `~/tractivity.tgz`, `~/secrets/*.csv` and `~/history` if still there. Tell Manager and SPV they can sign in (their start date is 2026-11-23 for staff). The DA stay
switched off until their start date: the first week of December, see `docs/runbooks/DA_ONBOARDING_DECEMBER.md`. Then `MAINTENANCE` must be `off` (checklist 11).

## 4. KPI start recommendation

History needs no KPI. Penjualan, Ringkasan and Wawasan read sales, traffic and scorecards directly, so they show the history. Capaian reads KPI definitions only: with none defined,
every card says there is nothing to score (this is tested). The recommendation: KPI and targets **start at the go live date, 2026-11-23, which is a Monday**.

- A daily or weekly KPI with "Berlaku mulai" 2026-11-23 never scores the history: the weeks and days before it are not valid periods for it (tested).
- A monthly KPI valid from 2026-11-23 would score all of November, history included (tested: 8 units of history plus 3 live units against one monthly target). So make the
  monthly KPI "Berlaku mulai" **2026-12-01**; November then has no monthly Capaian.
- The Manager sets it on **KPI**: create the KPI with its period, set "Berlaku mulai", then add the targets. A target can be corrected later with a reason.

## 5. Notification behaviour during the launch

The five DA are switched off in step 9 so the minute-by-minute job neither reminds them nor tells the staff "DA belum mulai". Switching them on is
`launch:accounts --activate-da --apply` in the DA onboarding runbook. The importer closes the alerts of the history (`ABAIKAN`), and a history scorecard has the same recorded time as
its capture time, so the "low scorecard" job never sees it as new. Both are tested (`history-import.test.ts`).

## 6. Time estimate

About 90 minutes for the whole run if nothing goes wrong: steps 2 to 4 take most of it (backup, copy, restore test). Do not start in the middle of a working day of the staff.

## 7. Rollback

Before step 13 (history), every step before it is reversible by the restore below or by doing nothing: the accounts and names changed can be changed again with the same commands.
After a failed migration (step 5): the app still runs the old version; nothing else was changed.

To go back to the state before the launch:

```bash
bash docker/ops/restore.sh backups/tractivity_YYYYMMDD_HHMMSS.dump     # the backup of step 2; type RESTORE when asked
```

What it does: stops the app, restores into a new database next to the live one, checks it, swaps the two names (the live one is kept under another name until you remove it) and starts
the app. **Data loss**: everything written after that backup is gone: for the staff period that is anything the Manager or the SPV recorded since step 2 (the app was frozen, so normally nothing).
If the failure is after step 13, the history is part of what the restore removes; run steps 9 to 13 again after fixing the cause.

## 8. After the launch

- The Manager creates KPI and targets (section 4).
- The owner changes usernames to email addresses later, one by one: Superadmin, Pengguna, "Ubah username" (sessions end; passkeys stay).
- The Regenesis names still missing are listed by `master:names` (plan): send them to the developer or edit the CSV and run step 10 again.
