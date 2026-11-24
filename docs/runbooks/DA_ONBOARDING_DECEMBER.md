# DA onboarding, first week of December

Audience: the owner and the SPV who bring the five DA (Bobi Sakadewo, Desi, Nino, Sekti, Syafika Yahya) onto Tractivity. The DA accounts exist and are switched off
(the launch runbook, step 9) so nobody is reminded or reported before the start date. This runbook switches them on and walks each person through the first day.
Commands run on the server in `~/tractivity`, with `alias dc='docker compose --env-file .env -f docker/compose.yml'`.

## 1. Two days before

1. Check the server: `bash docker/ops/doctor.sh` (no FAIL), and in the app, as the Superadmin, **Sistem**: "Notifikasi push: aktif".
2. Every DA tablet: Android Chrome, the app opened once with signal and added to the home screen (the offline shell is kept only after a visit with signal).
3. Decide each DA's start date and shift (Pagi 08.00 to 17.00, Middle 11.00 to 20.00, Siang 14.00 to 22.00). The reminder comes ten minutes before the shift.
4. Mark known days off in **Hari libur** (Manager). A DA with a day off is not reminded and not reported; the screen says "Hari ini libur" and opening the day stays optional.
5. KPI and targets: the daily and weekly KPI start on 2026-11-23, the monthly one on 2026-12-01 (`LAUNCH_PRODUCTION.md`, section 4). Check **KPI** before the DA start.

## 2. The day before: switch the accounts on

```bash
dc run --rm tools node_modules/.bin/tsx scripts/launch-accounts.ts --activate-da
```

Expected: lines `BA <username>: will be switched on` for each DA that is off, "Nothing changed". Then:

```bash
dc run --rm tools node_modules/.bin/tsx scripts/launch-accounts.ts --activate-da --apply
```

Expected: the same lines with "was switched on", and the final table with `yes` in the active column for the five BA. Run it again: only "already active". If the DA have never
had a password (the account was created by the launch run), the temporary passwords were handed over then; to give a new one use **Pengguna, Reset kata sandi**.

Do not switch a DA on before the start date: from the first minute of an active account the job reminds the DA and tells the SPV "DA belum mulai kerja".

## 3. The first morning, with each DA (15 minutes)

On the DA's tablet, with the SPV next to them:

1. **Sign in** with the username and the temporary password; choose a new password (10 characters or more) and write it down only in their own password manager or notebook.
2. **Fingerprint or face** (optional, recommended): Akun, Tambah sidik jari atau wajah. Next time the sign in button for it is enough.
3. **Notifications**: Akun, Notifikasi, Aktifkan di perangkat ini, Izinkan, then Kirim notifikasi uji. If it does not arrive, `docs/runbooks/PUSH_NOTIFICATIONS.md`, section 5.
4. **Start the work day** (Hari Ini, Mulai hari kerja): choose the store and the shift, count all 31 products (the button "Isi sisanya 0" fills what is not in the store with 0).
5. **Record a sale**: Jual, the customer name and phone (or skip), the products and quantities, save. Cancel one to see how a correction looks (only the same day).
6. **Traffic**: Traffic, "Berapa orang yang masuk ke lorong derma skincare", the people who came, the ones approached, and the two free notes.
7. **Without signal**: switch the tablet to airplane mode, record a sale, switch it back and watch it arrive once. The corner mark says how many are waiting.
8. **Close the day**: Selesai hari kerja, count the closing stock, confirm.
9. **A day off**: tell them what the "Hari ini libur" card means, and that nothing needs to be filled in on a day off.

Two DA never share one tablet at the same moment. If they must, each signs out first; a sale waiting on the tablet stays with the person who recorded it.

## 4. The first week: what the SPV and the Manager watch

| When | What | Where |
|---|---|---|
| Every morning | who started: DA belum mulai arrives as a notification 30 minutes after the shift start | Aktivitas |
| Every evening | open days that were not closed (they show in Perlu dilihat the next day) | Perlu dilihat |
| Day 2 | the first sales and traffic of every DA are in the dashboards | Ringkasan, Penjualan, Data traffic |
| Day 3 | stock counts are complete for every store (no store "belum dihitung" for the 14 products in the stores) | Stok realtime |
| End of week | the weekly KPI (from 2026-11-23) shows a score for every DA | Capaian |
| End of week | the Guardian report of the month is not due yet; it is imported in December for November | Verifikasi |

## 5. If something goes wrong

| Symptom | What to do |
|---|---|
| A DA cannot sign in | Pengguna, check the account is active; Reset kata sandi gives a new temporary password |
| A DA sees "Wilayah belum diatur" | Pengguna, edit the account, choose the region (Sekti has none yet) |
| A sale is stuck waiting | open the corner mark to read the reason, send again or discard; never clear the browser data before it is sent |
| The DA signed out by itself | the session ends after 20 minutes without touching the screen (12 hours at most); the unsent records stay on the tablet |
| A notification does not arrive | `docs/runbooks/PUSH_NOTIFICATIONS.md` |
| A wrong username | the Superadmin changes it in Pengguna, Ubah username (the DA signs in again; the fingerprint stays valid) |
