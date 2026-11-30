# Revision 9 update: store assignment, October history, Help

For the owner, on the production server. Every command that changes data has a check run first that
writes nothing. Stop at the first step whose result differs from "Expected" and ask before going on.
Commands use the alias of `docs/runbooks/LAUNCH_PRODUCTION.md`:

```bash
alias dc='docker compose --env-file .env -f docker/compose.yml'
```

What this update brings (decisions D167 to D170 in `docs/DECISIONS.md`):

- migration `0011_revision_9_ba_outlets` (one new empty table, nothing existing changes);
- the "Atur toko kerja" dialog on the Pengguna page and the DA start screen that offers only those stores;
- `assign:stores` to load the coverage sheet, `history:sales` to import the October sales report;
- the rewritten Help page, and the build check that keeps real data out of the image.

## 1. Backup and restore test

As in `LAUNCH_PRODUCTION.md`, steps 3 and 4:

```bash
dc exec -T backup bash /ops/backup.sh
bash docker/ops/restore-test.sh backups/tractivity_YYYYMMDD_HHMMSS.dump
```

Expected: "Restore test passed. The scratch database is removed." Copy the dump off the server.

## 2. Update the application

On Windows, in the project folder (the `--exclude` list keeps every Excel file and `data-history` out of the package):

```powershell
tar --exclude=node_modules --exclude=.next --exclude=.git --exclude=secrets --exclude=backups `
    --exclude=test-results --exclude=playwright-report --exclude=.env --exclude="*.xlsx" --exclude=data-history `
    -czf ..\tractivity.tgz .
scp ..\tractivity.tgz NAMAUSER@IP-SERVER:~/
```

On the server:

```bash
tar -xzf ~/tractivity.tgz -C ~/tractivity
cd ~/tractivity && bash docker/ops/update.sh
```

Expected: the build prints "check-standalone: no real data or secrets in the build output", the migration reaches
`0011_revision_9_ba_outlets`, and the last line is "Updated. The app is ready." If the migration fails the old version keeps running.

## 3. Send the two workbooks and the October mapping

On Windows:

```powershell
ssh NAMAUSER@IP-SERVER "mkdir -p ~/history9"
scp "Database BA URIAGE AND STORE.xlsx" "REPORT PENJUALAN URIAGE by DA - GUARDIAN - Okt.xlsx" NAMAUSER@IP-SERVER:~/history9/
scp -r data-history\prep\oktober NAMAUSER@IP-SERVER:~/history9/oktober
```

Expected on the server: `ls ~/history9 ~/history9/oktober` lists the two `.xlsx` files and `peta_ba.csv`, `peta_outlet.csv`, `peta_produk.csv`.

## 4. Store assignment from the coverage sheet

Check (writes nothing):

```bash
dc run --rm -v ~/history9:/h:ro tools node_modules/.bin/tsx scripts/assign-stores.ts \
  --file "/h/Database BA URIAGE AND STORE.xlsx"
```

Expected: NINO to `nino` with 6 stores, DESI to `desi` with 11, SYAFIKA YAHYA to `syafika.yahya` with 9, BOBI SAKADEWO to `bobi.sakadewo`
with 8 (Pondok Indah Mall 3, Puri Indah Mall 2, Ruko Sabang, Summarecon Dua, Taman Angrek 2, Tangerang City Mall, Margo City Depok 2,
Summarecon Mall Bekasi), no unknown store, and `sekti` under "Active DA not in the sheet". Then write:

```bash
dc run --rm -v ~/history9:/h:ro tools node_modules/.bin/tsx scripts/assign-stores.ts \
  --file "/h/Database BA URIAGE AND STORE.xlsx" --apply
```

Expected: the same four lines with "store(s) assigned" and "Done". Running it again says "unchanged" for every DA.

**Sekti is not in the coverage sheet.** Until she has stores she keeps every store of her main region, or none if she has no main region.
Assign her stores by hand: Pengguna, row Sekti, menu, Atur toko kerja, tick the stores, Simpan toko kerja. In October she worked at
Kota Kasablanka, which the sheet gives to Desi; a store may be assigned to two DA, the rule "one DA per store per day" still holds.

## 5. October sales history

Check (writes nothing):

```bash
dc run --rm -v ~/history9:/h tools node_modules/.bin/tsx scripts/import-sales-report.ts \
  --file "/h/REPORT PENJUALAN URIAGE by DA - GUARDIAN - Okt.xlsx" --maps /h/oktober --month 2026-10 \
  --report-out /h/report-oktober.md
less ~/history9/report-oktober.md
```

Expected:

- "Baris bulan lain (tidak dibaca): 46" (the November lines, already in the form history);
- "Baris dibaca: 58 (diimpor 58, dilewati 0, konflik 0)", "Hari kerja: 41, total 65 unit";
- per DA: bobi.sakadewo 9 days 15 units, desi 9 and 18, nino 10 and 13, sekti 8 and 14, syafika.yahya 5 and 5;
- no "Nama yang tidak ada di basis data";
- "Akan dibuat: Hari kerja 41, penjualan 41 (58 baris produk)". A line under "Hari yang terhalang" means that DA already has a day on
  that date (from the form history or the app); it is left alone. Ask before applying if there is one.

Apply, with the app stopped so no alert is sent while the anomalies of these days are being closed:

```bash
dc stop app
dc run --rm -v ~/history9:/h tools node_modules/.bin/tsx scripts/import-sales-report.ts \
  --file "/h/REPORT PENJUALAN URIAGE by DA - GUARDIAN - Okt.xlsx" --maps /h/oktober --month 2026-10 \
  --report-out /h/report-oktober-applied.md --apply --backup-done
dc up -d app
```

Expected: "DITERAPKAN", the same counts as the check, and a "Peringatan" line with the findings set to ABAIKAN. It is one transaction:
all or nothing. Running it again creates nothing ("Sudah ada dari impor sebelumnya: hari kerja 41").

Mapping notes (from `~/history9/oktober`): "Sutrisno" is `nino`; "LIPPO MALL PLUIT" is GUARD MALL PLUIT, because Syafika (the DA of that
line) covers GUARD MALL PLUIT in the coverage sheet and Emporium Pluit belongs to Nino; "THERMAL APRICOT MCLR WATER 250ML" is MICELLAR
WATER NDS 250ML (the apricot bottle, normal to dry skin). To change a mapping, edit the CSV and run the check again.

## 6. Verify in the app

- Ringkasan, period 1 to 31 October: 65 units, 41 work days, 5 DA.
- Penjualan, same period: 41 transactions, all "Aktif".
- Stok realtime and Perlu dilihat: unchanged (the October days carry no stock count and their findings are ignored).
- Pengguna: column "Toko kerja" shows 6, 11, 9, 8 and Sekti's count.
- Sign in as a test DA (or watch a DA on the first day): the start screen lists the assigned stores with their region.
- Bantuan: the guide opens, the table of contents and the search work.

Then delete the real data: `rm -r ~/history9`.

## 7. If something goes wrong

The update and both scripts keep the database consistent (one transaction each). To return to the state before the update, restore the
backup of step 1 as described in `LAUNCH_PRODUCTION.md`, section 7.
