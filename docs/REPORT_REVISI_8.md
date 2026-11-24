# Report: Revision 8 (production launch round)

Branch `launch-production`. Requirements: `docs/PROMPT_REVISI_8.md`. Running log: `docs/launch/PROGRESS_REVISI_8.md`. Decisions D149 to D166:
`docs/DECISIONS.md`. Owner summary in plain Indonesian: `docs/launch/RINGKASAN_REVISI_8.md`.

Nothing was run against a production database. Every test ran on throwaway databases (Testcontainers, scratch databases, the end to end database). The one real data
check is the history preview, which reads the two real Google Form files and writes nothing to any database.

## 1. What was built, per phase

Verification terms: "unit" is the Vitest unit layer, "integration" runs against real PostgreSQL 18, "e2e" is Playwright against the production standalone build in a phone and a desktop project.

| Phase | Built | Main files | Verified by |
|---|---|---|---|
| R0 Preflight | Baseline: the lint and rule failures of the uncommitted importer fixed (the rule was not weakened); baseline integration 24 files, 1296 tests | `docs/launch/PROGRESS_REVISI_8.md` | `pnpm quality`, full integration |
| R1 Naming layer | `guardian_name` for stores and products (migration 0008 with backfill), our name for display, Guardian name for matching; `pnpm master:names` (plan, apply, template), CSV with the 14 confirmed product names | `src/domain/master-names.ts`, `src/server/services/master-names.ts`, `scripts/master-names.ts`, `drizzle/0008_*`, master screens | `migration-0008.test.ts` (from the previous schema with rows), `naming-layer.test.ts`, unit tests |
| R2 DA term | Every user visible "BA" is "DA (Derma Advisor)", the code keeps `BA`; two new rules in `check:rules` | `src/lib/role-labels.ts`, i18n files, `scripts/check-rules.ts` | `check:rules` tests, e2e |
| R3 Authentication | 2FA removed from the sign in (tables kept), passkeys (WebAuthn), real session limits (20 minutes idle, 12 hours absolute, Superadmin settings, warning two minutes before), session cookie without Max-Age, usernames may be an email address (migration 0009) | `src/server/auth/{sessions,login,passkeys}.ts`, `src/components/auth/*`, `drizzle/0009_*` | `passkeys.test.ts` (virtual authenticator), `sessions.test.ts`, `migration-0009.test.ts`, e2e |
| R4 Offline sale | Service worker serves six DA documents from one cache (exact paths, only plain 200, emptied on sign out), identity read from the device only when the server cannot answer, items of another account wait for their owner | `src/app/sw.ts`, `src/lib/offline/*`, `src/components/ba/{identity,offline-warmup}.tsx` | `offline-shell.spec.ts` (two sales offline arrive once each), `outbox.test.ts`, `pwa.spec.ts` |
| R5 Guardian import | The error says what was looked for; UTF-8, UTF-16 and Windows 1252 text; a stray quote no longer loses the file; header aliases in one file | `src/server/guardian/sheet.ts`, `src/domain/guardian/aliases.ts` | `guardian-variants.test.ts` (13), `guardian-import.test.ts`, `guardian-flow.spec.ts` |
| R6 Store classification | Read only variables from the master data, manual class by SPV, Manager and Superadmin, dry run of a rule, value matrix with paste, one sentence explanation, a render boundary, migration 0010 | `src/server/services/classification.ts`, `src/domain/classification-text.ts`, `manual-class-screen.tsx`, `classification-matrix.tsx`, `drizzle/0010_*` | `classification-r6.test.ts` (14), `migration-0010.test.ts`, unit (17), e2e |
| R7 Holiday scheme | DA screen "Hari ini libur", Libur in the activity feed, "Libur untuk semua DA", retroactive days off need a reason, a day off that is worked is not subtracted from the target | `src/server/services/kpi.ts`, `shifts.ts`, `activity.ts`, `docs/launch/SKEMA_HARI_LIBUR.md` | `days-off.test.ts` (12), engine unit test, `days-off.spec.ts` |
| R8 Traffic wording | "Berapa orang yang masuk ke lorong derma skincare" everywhere; history rows read as "tidak tersedia" and not zero in the funnel, the rate, the table, the exports and the insights | `src/domain/field.ts` (`browsingOf`), traffic screens, exports | `traffic-unavailable.test.ts` (4), `field-rules.test.ts` |
| R9 SPV export | Export page and whole workbook for the SPV (operational sheets), customers, accounts, master data, KPI, targets and audit log stay Manager only; every download audited with its filters | `src/domain/export-access.ts`, `exports/*` routes, `export-screen.tsx` | `exports-full.test.ts`, `field-data.spec.ts` |
| R10 Push | Status ON, OFF or BROKEN with a reason (the key pair is checked, not only present), the test button names the push service's answer, Superadmin status panel, the browser resubscribes when the key changed, compose and `doctor.sh` fixed, two runbooks | `src/server/push-keys.ts`, `notifications.ts`, `notification-card.tsx`, `docs/runbooks/PUSH_*` | `push-keys.test.ts`, `push-status.test.ts` (13), `notifications.test.ts`, e2e |
| R11 Tables | Column kinds and widths, no mid-word breaks, scrolls inside its box, sticky first column and header, `LongText` | `src/components/dash/sortable-table.tsx` | `tables.spec.ts` (16 pages and 4 tabs at three sizes, plus a test that the check fails on a squeezed table), 30 screenshots |
| R12 Username change | Superadmin only, reason required, sessions end, passkeys stay, audited | `changeUsername` in `src/server/services/users.ts`, `change-username-dialog.tsx` | `username-change.test.ts` (10), `username.spec.ts` |
| R13 Production state | `pnpm launch:accounts`; the history importer resolves our names first and the Guardian names second; Desi's rows 7 and 8 are days off | `src/server/services/launch-accounts.ts`, `scripts/launch-accounts.ts`, `history-import.ts` | `launch-accounts.test.ts` (13, scratch database, including the command line), `history-import.test.ts`, the real files through `history:preview` |
| R14 Readiness | Missing counts are not zero in two anomaly rules, KPI start and notification tests, runbooks, checklist, QA sheet regenerated, stale 2FA text corrected, `MAINTENANCE` reaches the container | `src/domain/anomaly/rules.ts`, `docs/runbooks/*`, `scripts/gen-qa-sheet.ts`, `docker/compose.yml` | `anomaly-rules.test.ts`, `kpi-start.test.ts`, `history-import.test.ts` |

Final verification of the whole branch: see section 5 for what was and was not run and the numbers.

## 2. Root causes of the QA failures

**Offline sale.** `src/app/sw.ts` registered `NetworkOnly` for every document request with `/~offline` as the fallback, so opening the sale form while offline always showed the offline page; the app never had its pages cached, so
nothing could run without signal even though the sale queue (IndexedDB) was correct. Fixed by serving exactly six DA documents from one cache that contains nothing about who is signed in (D155).

**Session never ended.** `SESSION_IDLE_MS` was 30 days, the cookie carried a 30 day `Max-Age` (so it survived closing the browser), and every authenticated request slid the expiry, including the minute-by-minute background polls, so a tablet left open
never expired. Fixed with an idle limit, an absolute limit, a session cookie, and only real activity (page loads, writes, an explicit activity call) counting; background requests carry a header that does not count.

**Guardian "Berkas tidak bisa dibaca atau tidak ada baris data".** Several causes, one message. The most likely one in the QA: the screen's month defaults to the current month and the sample files are dated September, so after the month filter
zero lines were left and the generic "unreadable" error was raised for a perfectly readable file. Also found and fixed: a CSV saved by Excel as "Unicode text" (UTF-16) was refused, an ANSI CSV was decoded as UTF-8, and a stray quote made the file `csv_malformed`. I could not reproduce the exact QA file (not available), so the claim is "most likely, and every
other cause found is fixed and tested". The real Guardian export format is still unseen.

**"Mengapa?" error on the classification page.** Not reproduced. The explain endpoint answered for every store of the test database, including stores with no value, no matching rule, a rule on an inactive class and a store with several matching rules.
The screen printed values through a function that returned the raw value; a value of an unexpected shape would be handed to React as a child and throw while drawing, and the whole page went down because there was no boundary. The hardening removes that class of fault
(every value is reduced to safe text, the page and the dialog sit in a boundary with a retry button, the explanation is built on the server) and tests cover each scenario. If the owner still sees an error, the code shown on the failure page identifies it.

## 3. Decisions where the prompt was silent

All are in `docs/DECISIONS.md` with reason and how to change; the ones that matter most:

- D149 naming layer: `name` is our name, `guardian_name` is the key for matching; "lacks a Regenesis name" means the two are equal.
- D151 to D154: the 2FA tables are kept (no destructive migration), the cookie name stays `tractivity_session` (a `__Host-` prefix would need `Secure` on every environment), usernames may be email addresses, session limits are Superadmin only.
- D155 service worker exception: only six DA documents, the CLAUDE.md "never do" list now names this single exception.
- D156 Next.js pinned to 16.4.6 (the build refused 16.4.2 for two advisories of a feature the app does not use).
- D158 manual class: one open row per store, closed with `cleared_at`, never deleted; the explanation always shows the rule's own result next to it.
- D159 holiday scheme: only Manager and Superadmin create days off; working on a day off is allowed and not subtracted from the target; a retroactive day off needs five characters of reason.
- D160 aisle count: no migration and no nullable column; the history note prefix marks the rows (the table is append only).
- D161 SPV export: the list of what stays Manager only; the SPV sales log has no customer columns.
- D162 push tells the truth about its status; D163 tables scroll and never break a word; D164 username change is an action on the same account; D165 launch accounts stop on any ambiguity; D166 a missing count is not zero.
- A Superadmin may rename their own account (they are signed out by it); "Libur untuk semua DA" does not include DA created later.

## 4. Deviations from the prompt, with reasons

1. **Commits.** R0 to R10 each have a commit named for the phase. R11, R12, R13 and the first part of R14 are in one commit (`feat(r11-r13)...`), because the work of these phases was interleaved in the same files (documents, i18n, the registry) and a
   session interruption left them together. The progress file has one section per phase.
2. **"Mengapa?" crash** is hardened, not reproduced (section 2).
3. **R11 screenshots** are of the table region of each page at the three sizes (30 pictures), not of the whole page; the first regression page is the live stock page and its picture is the first in the list. The long real store names appear in the data of the check but not necessarily in the first rows of every picture.
4. **R6 value matrix**: pasting directly into a cell with Ctrl V is not supported; the paste panel covers it.
5. **R9**: nothing about the Manager's own exports changed; the SPV gets the same files minus the Manager only list.
6. **R10**: no sender is built from a wrong key and no public key is handed out, which also makes an install with half a key report BROKEN instead of silently failing; this is stricter than the prompt asked.
7. **R13**: the account script refuses to change the role of an existing target account (it reports a problem) instead of changing it, which is more conservative than "ensure the right role".
8. **Security checks (R14.7)**: `pnpm audit --prod`, gitleaks, semgrep and trivy were re-run; ZAP and Schemathesis were **not** re-run (they need the throwaway load server and large image downloads; run them once before opening access). Results: audit 2 moderate build-time findings (as before), gitleaks 0 leaks in 125 commits, semgrep 0 findings, Trivy 0 Node.js findings and 38 Debian OS package findings in the image (57 before). See `docs/reports/SECURITY_REPORT.md`, section "Revisi 8".
9. **Two existing tests were changed because a rule changed**: `kpi.test.ts` (reasons of five characters for past days off), `anomaly-rules.test.ts` (a missing count is not zero), and the old e2e classification flow
   (two step rule dialog, the matrix instead of a per variable list), each with a note in the test. `export-safety.test.ts` now skips a plain negative number, which is a number and not text (a flake that appeared with data from other tests).

## 5. What could not be verified, and why

- **Real devices**: passkeys on a real Android and iPhone (the virtual authenticator proves the protocol, not the device UI), push delivery to a real device (a fake sender proves everything up to the push service), the iPhone Home Screen flow, the offline shell on the real company tablets.
- **The real Guardian report format**: only the owner's samples and generated variants exist.
- **A server run**: nothing was run against the production server, the production database or Docker on Ubuntu. The ops scripts were syntax checked and the key pipeline of `push-keys.sh` run locally; `doctor.sh` and `launch-accounts` on the server are untested there.
- **The history import on the real database**: the real files were planned through `history:preview` (no database) and the importer is tested on throwaway databases; the first real run is the owner's.
- **Browsers other than Chromium** in the end to end layer, and a browser that cannot do WebAuthn.
- **The exact cause of the "Mengapa?" crash** (section 2) and of the QA Guardian failure beyond the likely one.
- **Final test runs** (24 November 2026, on the final code unless said otherwise):
  - `pnpm quality`: green (check:rules, Biome, `tsc`, 585 unit tests in 50 files).
  - Whole integration suite, last run on the final code: **37 files, 1315 tests, all passed**. Earlier full runs found three problems that were fixed in the tests, not the product: a plain negative number in a stock export was read as a formula, a too strict check in my days off test, and the doubled tap test of `security.test.ts` used a list of products taken at the start of the file, so it failed whenever another test file added a product in the meantime (it now reads the active products at the moment of the call).
  - Playwright on the production build, phone and desktop projects: 368 passed, 63 skipped (tests that belong to one project), 1 failed in the first run of the final code: `feedback.spec.ts` "switching an account off" on the phone (a menu that did not open in time under load). The whole `feedback.spec.ts` passed twice in a row afterwards (22 of 22). Earlier full runs found and fixed: a help text with an unbreakable path that spilled at 320 px, a table cell with a very long hostile name (now `overflow-wrap: break-word`), the SPV link walk that still expected no export page, a flaky choice in a phone sheet, and a warm-up request whose body nobody read (it kept the test browser from ever being "idle"; fixed in `offline-warmup.tsx`).
  - The layout suite (`fit`, `layout`, `responsive`, `tables`) passed: 68 passed, 55 skipped.

## 6. Risks that remain, ranked

1. **First real history import and account script on production.** Mitigation: both plan by default, stop on ambiguity, run inside the numbered runbook with a backup, a copy off the server and a restore test first.
2. **Push has never been delivered to a real device**; an iPhone needs the Home Screen install. Mitigation: the status and the test button now say exactly why; the real test is planned with the owner.
3. **The shared test catalog**: the integration files share one catalog of products; the one test that depended on it was fixed, but a future test that counts every active product can meet the same race. Not a product fault.
4. **Real DA behaviour in December**: tablets that never opened the app online cannot start it offline; a DA who clears the browser data loses unsent sales.
5. **Names**: about 45 of the 77 stores and 17 of the 31 products still lack a Regenesis name; screens show the Guardian name until they are filled.
6. **Passkey labels**: after a username change the phone's own list may keep the old name as a label (cosmetic).
7. **KPI start**: if the Manager sets a monthly KPI valid from 23 November, November's capaian includes the history. The runbook says 1 December.
8. **Serwist build tool advisories** (moderate, build time only) remain in `pnpm audit --prod` (D156).

## 7. Commands and their order for the production run

Summary of `docs/runbooks/LAUNCH_PRODUCTION.md` (the runbook is the authority; it has the expected output and the stop condition of every step):

1. Freeze the users (`MAINTENANCE=on` in `.env`, `dc up -d app`).
2. `dc exec -T backup bash /ops/backup.sh`, then copy the file off the server with `scp`.
3. `bash docker/ops/restore-test.sh backups/<file>`.
4. On Windows `tar` and `scp` the archive (without `*.xlsx` and `data-history`), on the server extract and `bash docker/ops/update.sh`.
5. `scp -r data-history` to `~/history`.
6. `bash docker/ops/push-keys.sh --check` (and `--apply` plus `up -d app` if needed).
7. `seed-production.ts` (plan, then `--apply`).
8. `launch-accounts.ts --adopt super-administrator` (plan), then with `--deactivate-da --apply --credentials-out`.
9. `master-names.ts` (plan, then `--apply`) with the CSV files from `~/history/prep`.
10. Check the accounts, `dc stop app`.
11. `import-history.ts` (check, read the report), then with `--apply --backup-done`.
12. `dc up -d app`, the read only SQL checks, `bash docker/ops/doctor.sh`, smoke tests as Manager, SPV and Superadmin, `MAINTENANCE=off`.
13. Remove the credentials file, the archive and `~/history`.
14. The first week of December: `launch-accounts.ts --activate-da --apply` (`DA_ONBOARDING_DECEMBER.md`).

## 8. Open items for the owner

- **Regenesis names still missing**: about 45 stores in `master_nama_toko.csv` (rows marked `ISI MANUAL`) and the 17 products that are not in the stores yet (`master_nama_produk.csv`, including `MICELLAR WATER NDS 250ML`). `master:names` (plan) prints the exact list at any time.
- **Micellar mapping**: `Miscelar Water Apple 200ml` is `MICELLAR WATER COS 250ML` and `Miscelar Water Appricote 200ml` is `MICELLAR WATER SS 250ML` (as decided); confirm after the first import that these two show the right names in the stock pages.
- **The SPV's real name**: Sigit Pratomo (username `sigit.pratomo`); the script takes `--spv-name` if it should change.
- **Usernames to change to email addresses later**: one by one in Pengguna, "Ubah username" (Superadmin).
- **DA start dates and shifts** for the first week of December, and the start date of the monthly KPI (1 December recommended).
- **Real device tests** for push and passkeys, planned together.

## 9. Additional recommendations (not part of the required work)

- Give the integration tests their own catalog (a scratch database per file) so the shared-catalog race cannot recur.
- Record the Guardian report format of the first real month as a sample file in the repository (with the data anonymised) and add it to the parser tests.
- Add a read-only "Cek peluncuran" page for the Superadmin that shows the verification queries of the runbook (counts, demo rows, flags) so the owner need not run SQL.
- Once the owner has the first real month, review the table `SHORT_LIMIT` (18 characters) and the column widths against real names.
- Plan the removal of the unused 2FA tables and settings in a later, separate migration, after the launch is stable.
