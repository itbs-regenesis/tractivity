# Sales of 1 to 9 December 2026: adding them on the server

For the owner, on the production server. The import only adds rows (D179): it changes and removes nothing, and running it twice
adds nothing the second time. Stop at the first step whose result differs from "Expected". Commands on the server use:

```bash
alias dc='docker compose --env-file .env -f docker/compose.yml'
```

## 0. Before

1. Update the server to **v1.4.0** first (`REVISION_10_UPDATE.md`, steps 1 to 3; it also applies when the server already runs 1.1.x
   to 1.3.0).
2. Ask the DA to open the app once while online, so a sale still waiting on a tablet is sent before the check. A sale that arrives
   after the import would be counted twice.

## 1. Send the file and the name mappings (from Windows, in the project folder)

These are real data and are not in Git, so they travel on their own.

```powershell
ssh NAMAUSER@IP-SERVER "mkdir -p ~/history-des"
scp "data-history\Sales 1-9 Desember 2026.xlsx" NAMAUSER@IP-SERVER:~/history-des/sales-des.xlsx
scp -r data-history\prep\desember-awal NAMAUSER@IP-SERVER:~/history-des/
```

## 2. Check (writes nothing)

```bash
cd ~/tractivity
dc run --rm -v ~/history-des:/h tools node_modules/.bin/tsx scripts/import-sales-report.ts \
  --file /h/sales-des.xlsx --sheet DATA --maps /h/desember-awal --month 2026-12 --late-entry --file-prices \
  --report-out /h/report-check.md
less ~/history-des/report-check.md
```

Expected:

- "Baris dibaca: 84 (diimpor 84, dilewati 0, konflik 0)" and "Hari kerja: 36, total 94 unit";
- per DA (days, units): aya 3 and 10, bobi.sakadewo 6 and 14, bogi 4 and 5, desi 6 and 20, nino 3 and 4, sekti 4 and 11,
  syafika.yahya 6 and 16, yati 4 and 14;
- **no** "Nama yang tidak ada di basis data" and **no** "Masalah pemetaan";
- "Nilai rencana: berkas dibanding aplikasi": the totals are equal, Rp 35.364.000, and "Selisih" is Rp 0. `--file-prices` stores the
  file's price per unit on these sales only (EAU THERMALE 50ML: 17 units at 122.000, 2 units at 120.000, as the file says). The list
  price in the app stays 120.000.

If the report says `user: superadmin` is missing, add `--importer <username of the Superadmin>` to every command.

Read these three lists, if present, before going on:

| List | Meaning | What to do |
|---|---|---|
| Hari yang sudah dibuka DA tanpa penjualan | The DA opened that day in the app but recorded no sale. The file's sales are added to it. | Check that the sales were not recorded another way. |
| Hari yang sudah punya penjualan di aplikasi | The app already has sales that day. Nothing is added. | If the file has more units, correct that day by hand in Penjualan. |
| Hari yang terhalang hari kerja lain | The DA opened another store, or another DA holds the store. Skipped. | Decide by hand which is right. |

Check two store mappings that the file words differently from the master list: "SUPERMALL KARAWACI" is read as GUARD LIPPO KARAWACI,
"SUMMARECON MALL SERPONG" as GUARD SUMMARECON DUA. To change one, edit `~/history-des/desember-awal/peta_outlet.csv` (column
`keputusan_anda`, no commas inside a cell) and run the check again.

## 3. Apply

```bash
dc exec -T backup bash /ops/backup.sh
dc run --rm -v ~/history-des:/h tools node_modules/.bin/tsx scripts/import-sales-report.ts \
  --file /h/sales-des.xlsx --sheet DATA --maps /h/desember-awal --month 2026-12 --late-entry --file-prices \
  --report-out /h/report-applied.md --apply --backup-done
```

Copy the new backup off the server. Expected: "DITERAPKAN" and the same counts as the check. It is one transaction: all or nothing. The
app keeps running.

## 4. Verify in the app

- Penjualan, 1 to 9 December: the new transactions show the customer as "Tidak berkenan dicatat"; transactions recorded by the DA themselves are
  unchanged.
- Capaian (Bulanan, December): units and rupiah include the new days.
- Run the check of step 2 again: "Akan dibuat: Hari kerja 0, penjualan 0".

Then remove the files from the server: `rm -r ~/history-des`.

## 5. If something is wrong

A single wrong transaction: correct it in Penjualan as a Manager (void with a reason); the app never deletes a sale. Many wrong ones:
restore the backup of step 3 (`LAUNCH_PRODUCTION.md`, section 7). A restore loses everything recorded after that backup, so decide
quickly.
