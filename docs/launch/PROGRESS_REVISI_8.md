# Progress log: Revision 8

Working branch: `launch-production`. Source of requirements: `docs/PROMPT_REVISI_8.md`. This file is appended to after
every phase: what was done, what was decided, what is open.

## R0. Preflight

Date: 2026-11-23.

### Repository state found

- Branch `launch-production`, HEAD `eaae394`.
- Uncommitted work that belongs to the launch preparation and was already present: the history importer
  (`src/domain/history/*`, `src/server/services/history-import.ts`, `scripts/import-history.ts`,
  `scripts/history-preview.ts`, `scripts/lib/history-xlsx.ts`, their unit and integration tests), the `history:import`
  package script and two lines in `.gitignore`.
- **Uncommitted change in `src/app/login/page.tsx` that is not part of this revision.** The change is a single line of
  trailing whitespace (`  ` before the closing brace of `LoginPage`). It has no semantic content. The repository formatter
  (Biome) rejects it, and the pre-commit hook runs the lint, so it could not stay as it was and still allow a commit.
  Biome normalised the whitespace. No behaviour of the login page changed. Reported here as the prompt requires.

### Baseline

| Check | Result before any change of this revision |
|---|---|
| `pnpm quality` | Failed: one `check:rules` violation (the word "promotion" in a comment of `src/domain/history/spv.ts`), five Biome formatting errors in the importer files and `login/page.tsx`, five `noUnsafeOptionalChaining` errors in `tests/integration/history-import.test.ts` |
| `tests/integration/history-import.test.ts` | Had never been run. After the lint fix it passes (4 of 4). No importer defect surfaced |
| `pnpm quality` after the fixes below | Green (526 unit tests) |

Fixes made in R0: comment wording in `spv.ts` (the rule was not weakened), formatter run over the importer files, the
integration test reads its first row through a small `one()` helper that fails loudly instead of using `?.` inside
`as Date`.

Full integration baseline: see the entry below once it has finished.

### Full integration baseline

`pnpm test:integration` after the R0 fixes: 24 files, 1296 tests, all passed (517 s). This is the baseline for every later phase.

### Root causes already established while reading code (confirmed by tests in their phases)

- Session never ends (R3.4): `SESSION_IDLE_MS` in `src/server/auth/sessions.ts` is 30 days and the cookie carries
  `Max-Age` of 30 days, so neither the 20 minute rule nor closing the browser could end a session. Every authenticated
  request also slides the expiry (once an hour), including background requests.
- Offline sale (R4): `src/app/sw.ts` registers `NetworkOnly` for every `document` request with the fallback `/~offline`, so
  a navigation to the sale form while offline always shows the offline page.

## R0 commit

Committed as "R0: preflight, importer baseline fixes".

## R1. Naming layer

### Done

- Schema and migration `0008_revision_8_naming_layer` (add nullable, backfill from `name`, then not null and unique index;
  idempotent statements). Migration test `tests/integration/migration-0008.test.ts` builds the previous schema (0007) in a
  scratch database, inserts a store and a product, applies the rest, and checks backfill, constraints and re-running. The helper
  `tests/integration/scratch-migration.ts` is reusable for later migrations.
- DTOs: `outletDto` and `productDto` carry `guardianName`; `catalogueItemDto` (DA product picker) does not. Create and update
  bodies accept `guardianName`; updating it needs `reason` (400 `VALIDATION_FAILED` otherwise) and writes it to the audit log.
- Services: `org.ts` (outlets), `products.ts`, `guardian.ts`, new `master-names.ts`; duplicate our name and duplicate Guardian name
  return 409 with `details.field` `name` or `guardianName` and a clear Indonesian message.
- CSV import and export: `nama`, `nama_guardian`, legacy `name` (see D149). Exports `Wilayah dan outlet` and `Produk` have a
  `Nama Guardian` column.
- UI: Data master shows both names (ours first), a filter "Hanya yang belum bernama Regenesis", a badge, and the form with the
  Guardian name and the required reason. The reconciliation screen shows both names. The Guardian matching screen says
  "Guardian name (our name)".
- `pnpm master:names` (plan by default, `--apply`, `--template`, `--stores`, `--products`). The template keeps the names an old
  file already holds, so the owner's hand prepared names are not lost.
- Seeds, fixtures and tests that insert outlets or products set both names.

### Call sites reviewed

| Call site | Decision |
|---|---|
| `src/server/services/guardian.ts` `loadCandidates` | Changed: matches on `guardian_name`. Display label shows both |
| `src/server/services/guardian.ts` `reconciliation` | Added `outletGuardianName`, `productGuardianName` to the rows |
| `src/domain/guardian/*` (parser, matcher) | Unchanged: they work on `{id, name}` candidates, now fed with Guardian names |
| `src/server/services/org.ts` outlet import | Changed: matches existing outlets by `guardian_name` |
| `src/server/services/products.ts` product import | Changed: matches existing products by `guardian_name` |
| `src/domain/imports.ts` | New headers, legacy header kept |
| `src/domain/store-list.ts` (coverage sheet importer) | The sheet holds Guardian store names: emits `nama_guardian` |
| `scripts/import-master.ts`, `scripts/pilot-init.ts` | Go through the CSV importers above; no change needed |
| `src/server/seed/base.ts` | Changed: applies the names file |
| `src/server/seed/dummy.ts`, `scripts/pilot-update.ts`, `tests/e2e/global-setup.ts`, fixtures | Set both names |
| `src/server/seed/qa.ts` | Selects by region, no name matching: unchanged |
| `src/server/services/exports-data.ts` (outlets, products) | Added `Nama Guardian` column |
| Other exports, dashboards, notifications, KPI screens | Show `name` (ours) by design; no change |
| Audit log | Old text never rewritten. Anomaly details and export snapshots store ids or the name at the time, which is ours |
| History importer (`src/domain/history`, `history-import.ts`) | Works on ids; its name resolution is adapted in R13 |

### Decisions and deviations

- Our name uniqueness: the prompt says unique among ACTIVE outlets. The existing unique index covers all rows (active or not).
  That is stricter and already enforced by the database, so it stays (a deactivated outlet keeps its name reserved).
- Tests that encoded the old CSV rule (`name` header required, issue field `name`) were updated: `tests/unit/imports.test.ts`
  (legacy header now yields `guardianName`, issue field `nama_guardian`).

### R1 verification

`pnpm quality` green (unit tests 541 at that point). Integration: the first full run had one failure, a test that encoded the old
CSV rule (`field: 'name'`), updated to `nama_guardian` and re-run green; all other files passed (26 files, 1309 tests).
New tests: `migration-0008.test.ts` (3), `naming-layer.test.ts` (10), `master-names.test.ts` (14 unit), extra CSV cases in
`imports.test.ts`.
Committed as "R1: naming layer".

## R2. Terminology (BA becomes DA)

### Done

- `src/lib/role-labels.ts` (`DA_TERM`, `ROLE_LABELS`, `ROLE_SHORT_LABELS`); the account role labels read from it.
- A scripted pass over string literals, JSX text and prose comments (never identifiers) in `src/lib/i18n`, `src/components`, `src/app`
  (including the OpenAPI route summaries), `src/server`, `src/domain`, `scripts` and `tests`; Markdown pass over
  `PANDUAN_PENGGUNA.md`, `QA_TEST_PLAN.md`, `README.md`, `DEPLOY.md`, `DEPLOY_CEPAT.md`, `TESTING.md`; the QA sheet script was
  transformed and `pnpm qa:sheet` regenerated the sheet and its Markdown.
- Push notification texts (`id-notify.ts`), export headers (`id-export.ts`, `exports-rev4.ts`), the default void reason ("Dibatalkan oleh
  DA"), the importer's report texts and the QA seed messages now say DA. Tests that asserted the old texts were updated.
- `check:rules` rules `no-beauty-advisor` and `no-standalone-ba` with unit tests (`tests/unit/check-rules.test.ts`).
- `docs/openapi.json` regenerated.

### Review of the repository wide search

| Hit | Decision |
|---|---|
| `Beauty Advisor`, `Brand Ambassador` | None left in `src` (the old account role label "Brand Ambassador" became "Derma Advisor") |
| `Dermo Advisor` | Left only where it quotes the Google Form header text that the history importer matches (tests and `scripts/lib/history-xlsx.ts` headings in the importer report) and in `docs/launch` documents, which describe the form by its real name |
| `Dermo` in `source: 'dermo-advisor'` | Stored audit identifier of the importer, not read by people. Left |
| Role code `'BA'`, `ba_id`, `/ba/...`, `BA_OUTLET`, `ba-ranking` route, cookie and storage keys, offline queue | Internal identifiers, unchanged by design (D150) |
| `COVERAGE BA`, `NAMA BA` | Headers of the owner's Excel files, matched by text. Left |
| Postgres trigger message "only a user with role BA" | Database text from migration 0000 to 0002, not user facing |
| `SPEC.md`, `REPORT_*`, `PROGRESS.md`, `DECISIONS.md` (up to D148) | Historical records. Left |
| `docs/Pre-Launch/*.pdf` | Owner's PDFs, not touched |

### Things the pass could not decide by itself (checked by hand)

- Exact strings `'BA'` used as column titles: `master-screen.tsx` header changed to `DA`. `scopeName.BA` and `scope.BA` values are 'DA' / 'Per DA'.
- Existing database rows that hold the old wording: the built in classification variable label (refreshed in R6). Test accounts named
  "BA Admin" exist only as flagged demo data and are removed by `seed:production`.

### R2 verification

`pnpm quality` green. Full integration suite on the committed R2 tree (run in a separate git worktree): 1309 tests, one failure:
the sales export header test expected the exact string `BA`, which the scripted pass deliberately leaves alone. Fixed (the header now
says `DA`) and committed with the R3 work, with the hook running as always.

## R3. Authentication

### Root cause of the session QA failures

`SESSION_IDLE_MS` was 30 days, `SESSION_ABSOLUTE_MS` 90 days, the cookie carried `Max-Age` of 30 days, and `resolveSession` slid the
expiry forward at most once an hour on EVERY authenticated request. There was no 20 minute rule at all on the server, and a cookie with
`Max-Age` survives closing the browser. Background polls (`useAsync` with `pollMs`) and the sync of the offline queue (every 15 s) were
also treated as activity.

### Done

- R3.1: 2FA removed (D151). Deleted: `src/server/auth/{totp,two-factor,trusted-devices,secrets}.ts`, the `/auth/2fa/*`,
  `/auth/trusted-devices*` and `/users/{id}/reset-2fa` routes, the activation page, three components, `scripts/reset-2fa.ts`
  (`pnpm user:reset-2fa` removed), the `qrcode` dependency, `TOTP_*` error codes. Database columns and tables untouched.
  Tightened: `auth.login_streak` audit entry when a streak completes; the username lookup prefers the username over an email.
- R3.2: passkeys (D152): `src/server/auth/passkeys.ts`, seven routes, `PasskeyCard`, `PasskeyLoginButton`, tests with a virtual
  authenticator (`tests/integration/virtual-authenticator.ts`, real CBOR, COSE and ES256 signatures, 13 tests).
- R3.3: usernames (D154), `src/domain/username.ts` (5 unit tests), migration `0009` (2 migration tests).
- R3.4: session lifetime (D153): `sessions.ts` rewritten, settings, activity heartbeat route, `IdleGuard`, login page message,
  background header (`src/lib/background.ts`), 10 integration tests with a controllable clock.

### Not done in R3

- Playwright tests for the idle guard and for passkeys with a Chromium virtual authenticator are written in the e2e phase
  (they need the production build), see R4 and R14.
- The offline interplay (a queue recorded by another account is kept and shown as "menunggu pemilik akun") is handled together with
  the offline work in R4.

## R4. Offline sale recording

### Root cause

`src/app/sw.ts` registered `NetworkOnly` for every document request with the fallback `/~offline`, so every navigation of a DA who
lost the signal (including `/ba/jual`) showed "Kamu sedang offline". The old `pwa.spec.ts` test asserted exactly that, so it was the
reproduction (it passed at HEAD). The data layer (outbox with `client_uuid` and `client_time`, cached `/today`, sync every 15 s and on
reconnect) already worked once a page was open.

### Done (D155)

- Offline shell: six DA documents kept by the service worker (NetworkFirst, exact path list, only plain 200 for the path asked, never
  a redirect, emptied on sign out and on a new worker activation). `OfflineWarmup` asks for them after sign in.
- The DA documents are identical for every person: `IdentityGate` asks `/api/v1/auth/me` after load and keeps the answer in
  IndexedDB (used only when the server cannot be reached or says 401); the layout and Today screen no longer receive the user.
- Items of another account on the same tablet stay on the device and are never sent under this one (`splitByOwner`); the sync sheet
  says "menunggu pemilik akun".
- Refused items stay on the device as "Ditolak" with the server's reason, with retry and discard buttons (existing behaviour, now tested).
- Help page: "Apa saja yang bisa dipakai tanpa sinyal?" and a clearer "Tidak ada sinyal".
- Tests: `tests/unit/outbox.test.ts` (8), `tests/e2e/offline-shell.spec.ts` (3 per project, mobile and desktop: shell offline, two sales
  recorded offline arriving once each with their own `client_time`, no personal data in the six documents, sign out empties the shell),
  `pwa.spec.ts` updated (account page never kept; cache holds only build assets and the six routes), `fixtures.ts` `allowOfflineNoise`.
- Not tested here: the delayed sync anomaly (`SINKRON_TERTUNDA`) is covered by `tests/integration/anomalies.test.ts` and
  `tests/unit/anomaly-rules.test.ts` (late sync is client time versus server time, which is what a queue produces); a 30 minute wait in
  Playwright was not worth it. Real tablets on a weak signal were not available.

### Other findings in this phase

- The passkey buttons had `whitespace-nowrap` and pushed the account page 33 px wider than a phone; fixed (the e2e sign out test caught it).
- `next build` refused 16.4.2 (advisories), pinned 16.4.6 (D156).
- The DA layout test needed a longer timeout (one more request per page).

## R5. Guardian report: "Berkas tidak bisa dibaca atau tidak ada baris data"

### Root cause (what could be established)

The message is the text of the error code `FILE_UNREADABLE`, and the server raised that same code for eleven different situations, so
the owner could not tell them apart. The sample files (`contoh_laporan_guardian*.csv`, the messy `.xlsx`) read correctly, so the failure
was not reproduced with them. Two things were found by building the test matrix:

1. **A file whose dates are all outside the chosen month gave exactly this message.** `applyMapping` threw `FILE_UNREADABLE` (`no_rows`)
   whenever zero lines were left after the month filter. The samples are dated September 2026 and the month on the screen defaults to the
   current month, so uploading a sample "always" failed with "tidak ada baris data". This is the most likely cause of the QA failure.
2. Two real format failures: a CSV saved by Excel as "Unicode text" (UTF-16 with a byte order mark) was refused as an unsupported type,
   and an ANSI ("CSV (Comma delimited)") file was decoded as UTF-8 and garbled. Also a stray quote in a title line made the whole
   file `csv_malformed`.

### Done (D157)

- Zero usable lines now raises `GUARDIAN_NO_ROWS` with what was looked for: the month, the header line, how many lines were read, which
  months the date column holds, how many lines were outside the month, total lines set aside and the problem lines by reason. The screen
  turns that into a sentence ("... 2 baris bertanggal di bulan lain (2026-09). Pilih bulan yang sesuai ...").
- Every `FILE_UNREADABLE` and `FILE_TYPE_UNSUPPORTED` reason has its own Indonesian text (`id.fileReasons`).
- Decoding: UTF-8 with or without BOM, UTF-16 LE and BE with BOM, and Windows 1252 when the bytes are not valid UTF-8. `.txt` and `.tsv`
  are read as delimited text. An old `.xls`, a workbook that is not one, a zip renamed `.csv` and binary content each get a named reason.
- A stray quote no longer loses the file: the strict parse falls back to line by line with quotes taken literally.
- A date cell that cannot be read is named ("Baris 4: tanggal tidak dikenali") and the line is set aside (it must not slip into the wrong month).
- The header aliases live in one file, `src/domain/guardian/aliases.ts`. Matching uses `guardian_name` (R1).
- Tests: `tests/unit/guardian-variants.test.ts` (13: UTF-8 with and without BOM, comma, semicolon, tab, Windows 1252, UTF-16 LE and BE, title
  block, blank lines, empty columns, total line, other header case and order, stray quote; XLSX with text and number cells, date cells and
  serial numbers, merged title cells, formula total row, cover sheet first, rich text), `tests/integration/guardian-import.test.ts` (4), the
  existing `guardian.test.ts` (full flow upload, map, match, finalize, reconciliation figures against an independent calculation),
  `tests/e2e/guardian-flow.spec.ts` (the screen: upload, columns, names, finish; and the "no line in this month" message).

### Header names the parser expects (to compare with the real Guardian export)

A header is compared after lower casing and removing punctuation and extra blanks: first the whole header, then as a part of a longer
title. The header row is the first of the first 15 rows that names at least two of the three required columns.

| Column | Required | Recognised names |
|---|---|---|
| Store (Guardian name) | yes | outlet, nama outlet, kode outlet, toko, nama toko, store, store name, nama store, cabang, nama cabang, branch, lokasi, site, nama site |
| Product (Guardian name) | yes | produk, nama produk, product, product name, item, item name, nama item, description, item description, deskripsi, deskripsi barang, barang, nama barang, artikel, article, article description, sku name, nama sku |
| Quantity | yes | qty, quantity, jumlah, jml, unit, units, terjual, qty terjual, qty sold, sold, sales qty, sales quantity, penjualan qty, jumlah terjual, jml terjual, pcs |
| Date | no | tanggal, date, tgl, tanggal transaksi, tgl transaksi, transaction date, sales date, tanggal penjualan, posting date |

Dates read: `YYYY-MM-DD`, `dd/mm/yyyy`, `dd-mm-yyyy`, `dd/mm/yy`, `5 Sep 2026` (Indonesian or English month names), Excel serial numbers and
Excel date cells. Quantities read: `1234`, `1.234`, `1,234`, `1.234,00`, `(5)` and `-5` as returns (netted), never fractions.
Not supported: a pivot table (products down, stores across; the screen says how to turn it around), `.xls`, password protected workbooks.
The real Guardian format is not yet known to us: if it differs, add the header spelling to `aliases.ts` or map the columns by hand on the
screen (the mapping can be saved as a template).

## R6. Store classification: fixes and the manual class

### Findings

The report said that "Mengapa" crashed the page. No fault was found on the server: the explain endpoint answered for every store of the
test database, including stores with no value, no matching rule and a rule on an inactive class. The explain dialog printed whatever the
API gave through a function that returned the raw value, so a value of an unexpected shape (an object or a list from a variable whose kind
was edited later) would be handed to React as a child and throw while drawing, and the throw took the whole page down because no
boundary existed. The exact crash was not reproduced; the hardening below removes the whole class of fault, and the regression tests cover
each scenario named in the report. This is recorded honestly in the final report as "not reproduced, hardened".

Other findings: the hand typed "Lokasi atau mal" variable made the store name and city a matter of typing, although both are master data;
the rule dialog saved at once with no way to see its effect; the values tab was one variable at a time.

### Done (D158)

- **Read only variables from the master data** (source `OUTLET_ATTRIBUTE`): store name (our name), Guardian name, city and region. They exist
  on every installation (created on first use and by migration `0010`), cannot be edited except switched off, and a rule can use them
  (`Kota sama dengan Bandung`). The hand typed `lokasi` is switched off by the migration only when nobody typed a value into it.
- **Manual class** (`store_class_overrides`): the SPV, the Manager and the Superadmin set the class of a store by hand, with a note, on the
  new page "Klasifikasi manual" (`/dasbor/klasifikasi-manual`, one row per store, a bulk action for selected stores). It beats the rules in
  every place the class is used (results, live stock, exports, transfer hints) until it is cleared. The computed class is always shown beside
  it. A clear closes the row (`cleared_at`), nothing is deleted. Every set and clear is audited with before and after. A DA gets 403.
- **Results page**: a "Manual" badge, the computed class next to the class in force, search by our name, Guardian name or city.
- **Explanation**: one sentence at the top ("Kelas A karena aturan 1 (Bandung ramai): Kota sama dengan Bandung dan ..."), per rule the position,
  the conditions as a phrase and, for a rule that did not match, one line per condition that failed or could not be judged; a collapsible
  "Cara kerja klasifikasi". Every value goes through `showValueText`, which cannot throw and never returns an object. The classification
  page and the explain dialog sit inside a `RenderBoundary` with a retry button.
- **Rules are looked at before they are saved** (Manager): the rule dialog first calls `POST /classification/preview` (a dry run that writes
  nothing) and shows how many stores would change class and which; only then "Simpan aturan". Any edit makes the earlier look stale.
- **Value matrix** (Manager): stores in rows, hand typed variables in columns with the rules that use each column, inline edit that saves per
  cell with a saved mark, arrow keys between stores, filters by region, store and "not complete", and a paste panel for a block copied from a
  spreadsheet (header optional, empty cell skipped, "-" clears, preview with problems before anything is written). Equal values are skipped,
  so pasting the same table twice adds nothing; one wrong value refuses the whole batch.
- **Exports**: the classification export has the class in force, "Kelas manual" (Ya or Tidak), the computed class, the rule and the note.
- **Demo data**: `purgeDummy` now also removes trusted devices, push subscriptions, notification settings and log, passkeys, challenges and
  manual classes of demo accounts and stores.

### Tests

`tests/unit/classification-text.test.ts` (10), `tests/unit/classification-paste.test.ts` (7), `tests/integration/classification-r6.test.ts`
(14: attribute variables, manual class precedence and clearing, audit, inactive class, bulk, permission matrix for SPV, Manager, Superadmin and
DA, Manager only builder routes, dry run writes nothing, matrix write and skip, whole batch refused, explain for every scenario, purge),
`tests/integration/migration-0010.test.ts` (3: from 0009 with rows, running the data part again, one open manual class per store).
End to end (`tests/e2e/revision-4.spec.ts`, mobile and desktop): the existing builder test was updated for the two step rule dialog and the
matrix (the rules that changed are noted in the test), a new test sets a class by hand as an SPV and takes it back, one proves a DA is refused.
The two new pages are in the accessibility and fit checks.

### Not done or limited

- Keyboard paste of cells directly into the grid (Ctrl V on a cell) is not supported; the paste panel covers the same need.
- The crash could not be reproduced (see Findings).

## R7. Holiday scheme (Skema hari libur): tested, fixed, explained

### Findings (current behaviour, traced in code and then proved by tests)

Days off live in `non_working_days` (one row per DA and date). They were read in two places only: the KPI engine (proportional target)
and the notification job (no reminder, no "DA belum mulai" for a DA with a day off today). Gaps against the principle "a day off means no
obligation and no alert":

1. The DA screen did not know about the day off: it showed "Mulai hari kerja" as on any day.
2. The activity page never showed a day off, so a supervisor could not tell "off" from "absent".
3. No way to set one day off for every DA (a national holiday needed 10 ticks and missed later accounts).
4. A day off set for a past date accepted a two letter reason, although it silently changes targets already running.
5. A day off on which the DA worked anyway still reduced the target, which punishes the work.
6. Anomalies and the "belum mulai" alert were already right (no work day, no flag; the job skips a DA with a day off), but nothing proved it.

### Done (D159)

- `GET /today` carries `dayOff` (reason or null). The DA home shows "Hari ini libur. Hari libur: tidak ada yang perlu diisi", with a
  secondary button "Tetap bekerja hari ini"; the open screen says opening is optional; with a shift on a day off a note says the work
  counts. Opening a day on a day off was never blocked and is not now.
- Activity feed: new kind `DAY_OFF` ("Libur") per DA and date, last 14 days up to today, region of the DA instead of a store
  (`outletId` is nullable now), filter by region works, a filter by store leaves it out.
- `markNonWorking`: `allDa: true` ("Libur untuk semua DA", active DA at that moment, one audit entry), a start before today needs a reason
  of at least five characters and is audited with `retroactive`, the answer reports `overridden` (days on which a work day already
  exists). `baIds` may be empty only with `allDa`.
- KPI engine: a day off on which the DA has a work day is not subtracted from the target.
- Texts: the Manager form says the rule in plain words and warns for a past date; the confirm dialog names the consequences; Help
  has "Hari libur, apa yang harus saya isi?" for DA and "Cara kerja skema hari libur" for staff; `PANDUAN_PENGGUNA.md` has a section;
  `docs/launch/SKEMA_HARI_LIBUR.md` has the table (situation, behaviour, who sees what) for the owner.
- Imported days off (Dermo Advisor form) are ordinary rows, so all of the above applies; a test proves the DA screen and the feed.

### Tests

`tests/integration/days-off.test.ts` (12): nothing done on a day off (no reminder at 07:52 and 08:40, no alert to the SPV, control DA is
reminded, no anomaly, DA screen, feed, store and region filters), working anyway, the KPI target with and without work on a day off,
created after the day was opened, retroactive reason and audit, duplicates and overlap, a range, all DA (inactive left out, one audit entry),
nobody chosen and not a DA, permissions (DA and SPV 403, Manager and Superadmin 201, SPV may read), imported rows. `kpi.test.ts` was
updated: its past dates now carry reasons of five characters or more (the rule changed) and the result has the two new fields.
`tests/e2e/days-off.spec.ts` (mobile and desktop): the DA screen, "Tetap bekerja hari ini", the SPV feed and 403, the Manager form with
"Libur untuk semua DA". New e2e account `baOff`.

### Limits

- "Libur untuk semua DA" does not include DA created later. Recurring days off (every Sunday) are not a feature.
- The proportional target only looks at days off that the DA did not work.

## R8. Traffic question wording and the aisle count that was never asked

### Done (D160)

- The DA question is now "Berapa orang yang masuk ke lorong derma skincare" (with a one line help text). The same words replace
  "melihat-lihat" in the DA funnel, the Manager and SPV traffic page (funnel, per day, versions), the insights card, the exports
  (header "Masuk lorong derma skincare"), the Help page and the user guide. The column is still `browsing`; only text changed.
- The imported history (1 to 22 November) has `browsing = 0` because the old form never asked it. The table is append only, so nothing
  is rewritten. The history importer already marks its rows with the note prefix "Data history" (now one constant,
  `HISTORY_TRAFFIC_NOTE_PREFIX`), and `browsingOf()` reads such a row as null. Null means "tidak tersedia".
- Every figure that used the value now treats null as missing: the day row and the version list show "Tidak tersedia" with an
  explanation, the funnel shows "Tidak tersedia" instead of 0 when no reported day has it, its percentage compares like with like (the
  aisle count of the days that have it over the visitors of those same days), the number of days without it is reported
  (`daysBrowsingNotAvailable`), the export prints "tidak tersedia", and the insights percentage leaves those days out. A real zero typed by
  a DA stays 0.
- No KPI metric reads the aisle count (the five metrics are units, units per SKU, transactions, units per transaction and active days),
  so the KPI engine needed no change; the dashboards and exports were the places a missing value could pass as zero.

### Tests

`tests/unit/field-rules.test.ts` (3 new), `tests/integration/traffic-unavailable.test.ts` (4: null on the day and in the funnel, like with
like with a real day, a real zero stays zero, export and insights), the e2e DA traffic test now uses the new label.

## R9. Data export for the SPV

### Findings

The download API already let the SPV take every kind that is not Manager only (`/exports/{kind}`, role checked on the server, the sales
log without customer columns). What the SPV lacked was the page and the menu entry (`/dasbor/ekspor` and the nav item were Manager
only) and the whole workbook (`/exports/all`, Manager only). The audit entry of a download did not record its filters.

### Done (D161)

- Rule per export. SPV may take: sales log (without customer status, name and number), Data Traffic, stock visits, work days, daily
  stock, the four rankings, scorecards, stock movements, live store stock and the classification. Manager only (and Superadmin):
  customers, accounts, regions and outlets, products, KPIs, targets and the audit log, because they hold customer contact data,
  staff accounts, settings or the audit trail. No file the SPV can take has a customer name or phone number.
- The export page and the menu entry are open to the SPV; the page hides what the server would refuse. The whole workbook is open to the
  SPV with the operational sheets only (`allExportKinds(role)`), the same size limits and the same gate that lets a few files build at a
  time. The Manager's workbook is unchanged.
- Audit: every download writes `export.downloaded` with who, the kind, format, rows or sheets, period, the filters (region, outlet, DA)
  and `personalData` (true only when customer data was in the file: the Manager's sales log, the customer file, the Manager's workbook).
- `src/domain/export-access.ts` holds the Manager only list for both the server and the page.

### Tests

`tests/integration/exports-full.test.ts`: every kind for the DA is 403 (also the workbook), a sweep over every kind the SPV may take as CSV
and Excel that finds no customer number, formula or customer column, the SPV workbook (operational sheets only, `personalData` false,
filters in the audit), the audit entry of a single download with its filters. The old test "SPV cannot take the whole workbook" was
replaced (the rule changed). `tests/e2e/field-data.spec.ts` (mobile and desktop): the SPV opens the page, sees no customer or audit
export and no personal data badge, downloads the workbook, and the server still refuses `/exports/pelanggan`.

## R10. Push notifications do not work

### Findings (the chain, read and then tested)

1. `install.sh` makes the VAPID pair only for a fresh install (it copies `.env.production.example` and fills it). A server installed before
   Revision 7 has empty `VAPID_*` lines, so push is off there. This is the most likely cause of "does not work", and it was invisible:
   the account card said so only in one sentence for every possible fault.
2. `docker/compose.yml` passed the two keys but not `VAPID_SUBJECT`. The job runs inside the `app` service (instrumentation), so no other
   service needs them.
3. `.env` changes reach the container only with `up -d app`; a plain restart keeps the old environment. `doctor.sh` only looked at `.env`,
   never at the container.
4. "Configured" meant "two strings exist". A malformed or mismatched pair reported as working, then `setVapidDetails` threw every minute in the
   job, and the test button answered `sent: 0` with no reason for every failure (the failure was only logged).
5. The browser reused an existing subscription made with another key after the server keys changed; the push service answers 403 forever.
6. The service worker `push` and `notificationclick` handlers, the public key delivery and the subscription endpoints were correct.

### Done (D162)

- `src/server/push-keys.ts`: `checkVapid` (shape, 65 and 32 bytes, and that the public key belongs to the private key) with five reasons.
  `pushStatus()` is ON, OFF (no key) or BROKEN; the public key is handed out and a subscription accepted only when ON; no sender is built from
  wrong keys, so the job no longer throws every minute.
- The account card shows "Notifikasi push: aktif / belum dikonfigurasi di server (kunci VAPID belum diisi) / tidak bisa dipakai" with the exact
  reason and who to tell. The test button returns `reason`, `devices`, `status` and `removed` (OK, NO_DEVICES, DEVICE_GONE, KEYS_REFUSED,
  BAD_REQUEST, RATE_LIMITED, PUSH_SERVICE_ERROR, UNREACHABLE, FAILED) and the card shows each in plain words.
- Superadmin, Sistem, Ringkasan: a Notifikasi push panel with the status, the job (running, last run, off), devices, people, failing devices and
  messages of the last 24 hours. The job remembers its last run and error in memory (`notifyJobState`).
- The browser starts a new subscription when the existing one was made with another key.
- Ops: compose passes `VAPID_SUBJECT`; `.env` examples list it; `doctor.sh` checks presence, shape and that the container has the keys, with the
  exact command to fix; `push-keys.sh --check`; the message says "up -d app", not restart. The outdated "2FA" remark in doctor was corrected.
- `docs/runbooks/PUSH_NOTIFICATIONS.md` (English) and `docs/runbooks/PUSH_NOTIFIKASI.md` (short Indonesian): commands, per platform steps (Android
  Chrome, iPhone Home Screen on iOS 16.4 or later), what each test answer means and a troubleshooting table; DEPLOY.md section 11b updated.

### Tests

`tests/unit/push-keys.test.ts` (5), `tests/integration/push-status.test.ts` (13: every status and reason, no sender from wrong keys, the API
withholds the key and refuses a subscription, the test route says why, the Superadmin block, each answer of the push service for the test
button, removal of a gone device), the existing `notifications.test.ts` (subscribe, send, expired cleanup, preferences per kind, reminders)
still passes, `tests/e2e/revision-4.spec.ts` checks the Superadmin status line. The openssl key pipeline of `push-keys.sh` and `install.sh` was run
on this machine and gave an 87 and 43 character pair whose public key matches the private key.

### Not verified

Delivery to a real device, behaviour behind a firewall that blocks the push services, and the iPhone Home Screen flow: for the session with the
owner.

## R11. Tables: column widths and readability

### Findings

Eighteen screens draw their tables with the one shared component `SortableTable` (the other `<table>` elements are the classification matrix,
the Guardian import preview and screen reader only chart tables). The root cause of the squeezed "Toko" column on the live stock page
("Per toko"): the first cell had `overflow-wrap: anywhere`, which makes the smallest width of that column almost nothing, so the browser
gave the width to the other columns and cut the name into single letters; the table was also `w-full min-w-[40rem]`, so it squeezed instead of
scrolling, and the first column was sticky only on a phone. The result was the one letter lines and the cut off last column of the owner's
screenshot (`docs/launch/screenshots/masalah-tabel-per-toko.png`).

### Done (D163)

- `SortableTable` now gives every column a kind: `name` (the first column, 14 rem at least, wraps at word boundaries), `text` (10 to 28 rem,
  word boundaries), `short` (one line: dates, statuses, codes), `number` (one line, 5 rem at least), `actions` (one line, 7 rem at least). A
  column that does not say is read from its data (figures and values up to 18 characters stay on one line, longer values are text, the
  column titled Tindakan is actions). No cell uses `overflow-wrap: anywhere` any more.
- The table is `w-max min-w-full`: it scrolls horizontally inside its box instead of squeezing, the header is sticky at the top and the first
  column is sticky at every width (10 rem on a phone, 14 rem otherwise).
- `LongText` (exported from the same file): very long text shows three lines and "lihat selengkapnya". Used for the reason columns of the audit
  log and of the days off table.
- Button columns (traffic revisions, live stock detail) are declared `actions`.

### Automatic check

`tests/e2e/tables.spec.ts` visits sixteen pages (and the four tabs of the classification page) at 1366x768, 1920x1080 and 820x1180 with the
Manager account, with two stores renamed to the long real names (`GUARD LIVING WORLD GRAND WISATA BEKASI`, `GUARD AEON MALL SENTUL CITY`).
For every visible table it fails when: a cell breaks words anywhere (computed style), a cell's content is wider than the cell, a word sits on
two lines (every token is measured with a range), the first column is under 14 rem (10 rem under 800 px), or a row is more than 170 px tall. A
second test squeezes the first column on purpose and proves the check fails. The spec has to run one test at a time (the server is shared).
With `TABLE_SHOTS=1` it saves a picture of each table to `docs/launch/screenshots/tabel-<page>-<size>.png`.

Pages checked (all 3 sizes): live store stock (the first regression page, "Per toko"), store stock visits, sales, achievement, traffic,
scorecards, store visits, attention, verification, KPI, days off, master data, users, audit log, manual classification, classification (Hasil,
Variabel, Kelas dan aturan, Nilai manual). 30 pictures are in `docs/launch/screenshots/`.

### Limits

- The sizes are the three named in the brief; the phone widths are covered by the existing collision detector in `fit.spec.ts`, which also
  runs against the new table.
- The Guardian import preview and the manual value matrix keep their own tables (nowrap cells, scrolling inside their box).
- A single unbroken token longer than its column (a 40 character code) can still overflow its cell; the check reports it as a cut off cell.

## R12. Superadmin can change a user's username

### Done (D164)

- `POST /api/v1/users/{id}/username` (Superadmin only; Manager, SPV and DA get 403, nobody signed in 401). Body: the new username and a reason
  (3 to 300 characters, required). Service: `changeUsername` in `src/server/services/users.ts`; it repeats the Superadmin check so no other
  caller can skip it.
- Validation as in R3.3 (`isValidUsername`: letters, digits and `. _ - +`, optionally an email address, 3 to 254 characters), stored lower case,
  a reserved name (`admin`, `root`, `system`, ...) is refused, the name the account already has is refused ("unchanged"), and a name taken by
  another account is refused with 409 whatever its case. The unique index decides when two requests race.
- The account stays the same one: id, sales, history and audit records refer to it by id. **Passkeys keep working**: a passkey is tied to the
  user id (the WebAuthn user handle is the id bytes, the credential row has `user_id`); the name only appears as a label in the phone's
  own list of passkeys, which keeps showing the old name until the person re-registers (cosmetic, said in the runbook). Proved in a test with a
  virtual authenticator that signs in after the rename.
- Every session of the account is revoked (the person signs in again with the new name; the old name no longer signs in). A Superadmin may
  rename their own account and is signed out by it (the dialog says so).
- Audit entry `user.username_changed` with the old name, the new name, the number of sessions ended, the reason and the actor.
- UI: Pengguna, row menu, "Ubah username" (Superadmin only) with the current name, the new name, the reason, and a confirmation that says
  "old becomes new", that the person signs in again and that fingerprint or face sign in stays valid.
- Where a username is shown or stored as text: `login_attempts.username` is the name typed at the time (history, left alone, a lockout counts per
  typed name so the new name starts clean); exports and screens read the name from `users` by id, so they show the new name beside the same
  rows (checked for the list of users and the traffic export); notifications and the activity feed use the full name.

### Tests

`tests/integration/username-change.test.ts` (10): success with sessions ended and the old name refused, case insensitivity and duplicates, invalid
and reserved and unchanged names and a missing reason, an email address as the name, the audit entry, permissions (Manager, SPV, DA, nobody),
404, a passkey that still signs in, the account keeping its sales, the Superadmin renaming themself. `tests/e2e/username.spec.ts` (mobile
and desktop): the whole flow in the screen with the reason rule and the confirmation, and a Manager who has no action and gets 403.

## R13. Production state: accounts, master data, history

### Done (D165)

- `pnpm launch:accounts` (`scripts/launch-accounts.ts`, logic in `src/server/services/launch-accounts.ts`): plan by default, `--apply` to change. It
  ensures the Superadmin, the three Managers (Andiar Rinanda Agastya, Ari Sulistianti, Dominico Adityo), the one SPV and the five DA
  (`bobi.sakadewo`, `desi`, `nino`, `sekti`, `syafika.yahya`) exist with the right role and full name, through the services of the Pengguna page
  (audited, sessions end, password and history stay).
- `--spv-name` (default "Sigit Pratomo"): the only SPV account is found by its role, whatever its login is (`john.doe`, `sigit.purnomo` or already
  `sigit.pratomo`), and renamed (full name and login, the login through the R12 service). More than one SPV, or a taken login, stops the run
  with a clear message and changes nothing.
- `--adopt super-administrator`: the owner's own Manager account becomes Andiar Rinanda Agastya (`andiar.rinanda.agastya`), also through R12. It fails
  when that login belongs to another account. Without `--adopt`, if no Andiar exists but `super-administrator` does, the run stops and asks for
  `--adopt` so the owner never becomes two accounts.
- `--deactivate-da` switches the five DA off until their start date (sessions end; works for a DA without a region, such as Sekti, which `updateUser`
  would refuse); `--activate-da` switches them on for the first week of December; both together are refused. Nothing is deleted or switched off
  without a flag. A role that differs from the expected one is reported as a problem, never changed silently.
- Temporary passwords of accounts that had to be created are printed once, and written to `--credentials-out` (mode 0600; on Windows the mode bits
  do not apply). The final table shows role, username, active and name, never a password. Safe to run again: the second run only says "already right".
- **History importer**: stores and products are looked up by OUR name (`name`) first, with the Guardian name as the fallback (a name that is one store's
  own name and another's Guardian name belongs to the first). The default SPV login is `sigit.pratomo`; the example no longer passes
  `--exclude-da 7,8`. Dermo Advisor rows 7 and 8 (Desi) are OFF rows: the importer ignores the numbers of an OFF row, so they import as days off on 2026-11-06 and
  2026-11-07 and the duplicate OFF row 25 is superseded. Checked against the real files with `history:preview` (no database): rows 7 and 8 are LIBUR with the
  flags TANGGAL_DITUKAR and LIBUR_TAPI_ADA_TOKO, row 25 is DIGANTIKAN; 38 rows imported, 11 days off, 1 superseded, 0 skipped. The earlier decision to drop the two rows is
  replaced, because the owner confirmed Desi was off. The 14 products of the form are the 14 SKUs in the stores this month; the other 17 SKUs have no count
  and show as not counted (R14).

### Tests

`tests/integration/launch-accounts.test.ts` (13, in a scratch database with the state the owner described): plan changes nothing and shows no password, SPV
rename by role with sessions ended and password hash kept, adoption of the owner account, an SPV already renamed by an earlier plan, idempotence, another SPV name, a missing
account created with a one time password, more than one SPV, a taken login, Andiar existing, the missing `--adopt`, a wrong role, the DA switch (sessions ended,
Sekti without a region, idempotent, audited, only with the flag, both flags refused), and the command line itself (plan, applying, the credentials file, no password in the table).
`tests/integration/history-import.test.ts` (2 new): lookup by our name and the Guardian fallback, an OFF row as a day off only.

## R14. Production readiness

### 1. Partial stock

Established by reading the code and by tests. A count that covers only 12 to 14 of the 31 SKUs (the history, or a supervisor's visit that counted some products):

| Place | Before | Now |
|---|---|---|
| Live stock (list, detail, per product, export) | Only counted products have a line; a product with no count never appears as Habis; the list shows "14/31" | unchanged, and the detail text now says the uncounted products are "belum dihitung atau belum masuk toko, bukan Habis" |
| Habis, Menipis, Aman | computed from the counted lines only | unchanged |
| Transfer suggestions | built from the stores that have a count of that product | unchanged |
| Store visit work list (alert "OUT_OF_STOCK") | counts only counted lines | unchanged |
| Anomaly STOK_BERTAMBAH | **a product with a closing count and no opening count was read as opening 0 and flagged as added stock** | a product without an opening count is left out |
| Anomaly KLAIM_MELEBIHI_SELISIH | **a sold product with no opening or no closing count was read as 0 and flagged** | a product that lacks either count is not checked |

The two rule changes are the smallest safe fix: complete counts behave exactly as before (the tests of complete days are untouched). Two older unit tests
encoded the "missing is zero" reading and were updated with a note in the test (`tests/unit/anomaly-rules.test.ts`); new tests cover a partly counted day.

### 2. Notifications and alerts from the history

The importer writes no notification log row and sends nothing (existing test). New test: after the import and the settling of the alerts, a supervisor with a
subscribed device and a switched off DA get nothing from the job at any hour; no anomaly flag of the DA is `BARU`. The history scorecard has `recorded_at` equal to
its capture time, so the "low scorecard" job (last 24 hours) does not see it. An **active** DA with no work day today is reminded and reported by design, which is why the
runbook switches the five DA off before the import and on for their start date.

### 3. KPI start

With no KPI defined every Capaian card says there is nothing to score (no error); Penjualan and Ringkasan read the sales, so the history is in them. A KPI valid from the go live date (2026-11-23, a
Monday) never scores the weeks and days before it; a MONTHLY KPI valid from 23 November would score all of November with the history in it, so the recommendation is: daily and weekly KPI from
2026-11-23, monthly KPI from 2026-12-01. How the Manager sets it is in the runbook (section 4). Test: `tests/integration/kpi-start.test.ts`, in a scratch database.

### 4 and 5. Hardening checklist and runbooks

`docs/runbooks/LAUNCH_PRODUCTION.md` (checklist table, numbered commands, expected output, stop conditions, time, rollback with its data loss, the read only SQL checks and the KPI
recommendation) and `docs/runbooks/DA_ONBOARDING_DECEMBER.md`. Findings while writing them: `MAINTENANCE` was read by the proxy but never reached the container, so it could not be switched from
`.env` (compose now passes it, default off); `VAPID_SUBJECT` was not passed either (R10); stale text about 2FA remained in the deployment guides, `.env` examples, `install.sh` and
`doctor.sh` (corrected, the missing `reset-2fa.ts` command removed from the guide). Wording check: no "Pilot", "QA" or "dummy" in what a person reads; the words "Contoh" and "data uji" appear only as a label on rows flagged as demo data,
none of which remain after `seed:production`.

### 6. Documents

`docs/PANDUAN_PENGGUNA.md` (a Revisi 8 section, the sections on sign in, accounts and settings rewritten, days off, SPV export, username change), the Help page (days off, username, export for SPV, classification,
live stock), `docs/DEPLOY.md`, `docs/DEPLOY_CEPAT.md`, `README.md`, and the QA sheet through its generator (`pnpm qa:sheet`, 145 cases, a new Revision 8 area of 25 cases, the 2FA cases replaced by passkey and session cases).
Generated files were not edited by hand.

### R14 verification record

- `pnpm quality`: green, 585 unit tests. Whole integration suite on the final code: 37 files, 1315 tests, all passed (three test-only problems found and fixed on the way, see the report, section 5).
- Playwright on the production build: 368 passed, 63 skipped, 1 flaky phone test that passed on its own twice. Fixes made on the way: the help text path, `overflow-wrap: break-word` in tables,
  the SPV link walk (the SPV has the export page now), a flaky sheet in the restock test, the offline test's expected console noise, the shell comparison ignoring stream chunk glue (the document grew past 16 KB), and the warm-up
  fetch now reads its response to the end.
- `pnpm audit --prod`: 2 moderate (Serwist build tool). gitleaks: no leaks. Semgrep: 0 findings. Trivy: 0 Node.js findings, 38 OS package findings. ZAP and Schemathesis not re-run (reason in `docs/reports/SECURITY_REPORT.md`, section 7).
- Security report updated: `docs/reports/SECURITY_REPORT.md`, section 7 (12 changes of this revision and the risks that remain, including the loss of the second factor).
