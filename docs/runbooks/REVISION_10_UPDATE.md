# Revision 10 update (1.4.0): event calendar, rupiah targets, DA analysis

For the owner, on the production server. Stop at the first step whose result differs from "Expected". Version 1.4.0 contains everything of 1.1.0 to 1.4.0; after this
update, the sales of 1 to 9 December are added with `DECEMBER_SALES_IMPORT.md`. Commands use:

```bash
alias dc='docker compose --env-file .env -f docker/compose.yml'
```

This update runs migrations `0012_revision_10_events_nominal` and `0013_revision_11_sale_unit_price` (one optional column on sale lines, D180). The first adds new tables for list prices and events and one more KPI metric. It
changes no sale, shift, stock or account row. Existing products get their current price from 2000-01-01.

## 1. Backup

```bash
cd ~/tractivity
dc exec -T backup bash /ops/backup.sh
bash docker/ops/restore-test.sh backups/tractivity_YYYYMMDD_HHMMSS.dump
```

Expected: "Restore test passed." Copy the dump off the server.

## 2. Package from the tag and send it

On Windows, in the project folder (only files in Git travel, no secrets or real data):

```powershell
git archive --format=tar.gz -o ..\tractivity-v1.4.0.tgz v1.4.0
scp ..\tractivity-v1.4.0.tgz NAMAUSER@IP-SERVER:~/
```

## 3. Update

```bash
tar -xzf ~/tractivity-v1.4.0.tgz -C ~/tractivity
cd ~/tractivity && bash docker/ops/update.sh
```

Expected: "check-standalone: no real data or secrets in the build output", the migration reaches `0013_revision_11_sale_unit_price`,
and "Updated. The app is ready."

## 4. Check the prices (read only)

```bash
dc exec -T db psql -U postgres -d tractivity -c "select count(*) as priced from product_prices" \
  -c "select count(*) as products, count(rrp_idr) as with_price from products where is_active"
```

Expected: `priced` equals `with_price`, and `with_price` equals `products` (31). A product without a price adds Rp 0; enter its
price in Data master before going on.

## 5. Create the rupiah KPI and the target (Manager, in the app)

1. KPI dan target, KPI baru: Nama "Nominal transaksi bulanan", Metrik **Nominal transaksi (Rp)**, Periode **Bulanan**, Berlaku
   mulai: leave today. Simpan.
2. Tambah target: Cakupan **Semua DA**, Target `20000000` (the field shows "Rp 20.000.000"), Bobot 1, Batas atas 100 (higher to
   reward going over), Proporsional off unless days off must reduce the target. Simpan.

Expected: Capaian (Bulanan, December) shows each DA with "Rp ... / Rp 20.000.000" and a percentage. The whole of December counts,
including the days before today: a monthly KPI is judged by the version in force at the end of the month (or today). November is
not judged.

## 6. Verify in the app

- Kalender event: add an event for one store, see its name under the date, then remove it.
- A DA account: the calendar icon at the top, and Performa shows the target and "Riwayat dan analisis penjualan".
- Capaian, Lihat rincian: the full analysis; Unduh Excel works.
- Ringkasan and Penjualan look as before.
- Ekspor data lists the four new downloads.

## 7. Back to 1.0.0 if needed

The 1.0.0 application reports "not ready" on a migrated database (it sees a newer migration), so going back means restoring the
backup of step 1. **Order matters:** put the 1.0.0 images in place first, then restore. `restore.sh` applies the migrations of the
build that is installed, so restoring while 1.4.0 is installed would migrate the old data again. Build the 1.0.0 images from a clean
folder that holds the `v1.0.0` package and a copy of `.env` (`docker compose --env-file .env -f docker/compose.yml build`), then run
`bash docker/ops/restore.sh` in `~/tractivity`. Everything recorded after the backup is lost, so decide quickly. Not tried on the
server. For later updates keep the old images first: `docs/PANDUAN_UPDATE_APLIKASI.md`, sections 4 and 9.
