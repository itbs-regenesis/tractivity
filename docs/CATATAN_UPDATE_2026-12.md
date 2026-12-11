# Catatan update Desember 2026: server dari 1.0.0 ke 1.4.0

Ringkasan semua yang berubah pada update ini, untuk pemilik dan pengembang berikutnya. Cara update di kemudian hari ada di
[`PANDUAN_UPDATE_APLIKASI.md`](PANDUAN_UPDATE_APLIKASI.md).

## Status

| Hal | Keadaan per 11 Desember 2026 |
|---|---|
| Server produksi | Sudah versi terbaru dan live (dilaporkan pemilik) |
| Impor penjualan 1 sampai 9 Desember | Sudah dijalankan (dilaporkan pemilik) |
| Hasil di server | Belum diperiksa oleh pengembang; perintah ceknya ada di bawah |
| Dorong ke GitHub | `main` dan tag sampai `v1.4.0` sudah ada di GitHub (diperiksa 11 Desember) |

## Perubahan per versi

| Versi | Isi | Keputusan | Rincian |
|---|---|---|---|
| 1.1.0 | Kalender event dan promo, KPI nominal transaksi (Rp), analisis per DA, empat ekspor baru | D172 sampai D176 | [catatan rilis](releases/v1.1.0.md) |
| 1.1.1 | Kalender satu halaman dengan popup; Capaian menjadi daftar satu kolom | D177 | [catatan rilis](releases/v1.1.1.md) |
| 1.2.0 | Grafik penjualan per minggu; pilihan periode 3 bulan | D178 | [catatan rilis](releases/v1.2.0.md) |
| 1.3.0 | Impor penjualan yang belum tercatat (hanya menambah); perbaikan galat judul satu huruf; pembaruan keamanan `unzipper` | D179 | [catatan rilis](releases/v1.3.0.md) |
| 1.4.0 | Baris impor bisa memakai harga per unit dari berkas | D180 | [catatan rilis](releases/v1.4.0.md) |

Alasan tiap keputusan ada di [`DECISIONS.md`](DECISIONS.md). Daftar perubahan lengkap ada di [`../CHANGELOG.md`](../CHANGELOG.md).

## Perubahan basis data

| Migrasi | Isi | Data lama |
|---|---|---|
| `0012_revision_10_events_nominal` | Tabel riwayat harga dan event; metrik KPI nominal. Riwayat harga diisi dari harga daftar produk di server, berlaku sejak 1 Januari 2000 | Penjualan, shift, stok, dan akun tidak diubah |
| `0013_revision_11_sale_unit_price` | Satu kolom baru yang boleh kosong, `sale_items.unit_price_idr` | Tidak diubah (kosong) |

## Data yang dimasukkan lewat impor

Hanya penjualan 1 sampai 9 Desember 2026 dari berkas pemilik. Bila sebelumnya tidak ada catatan untuk hari-hari itu: 36 hari kerja,
36 transaksi, 84 baris produk, 94 unit, Rp 35.364.000. Pelanggan tertulis "Tidak berkenan dicatat". Tidak ada data stok atau
traffic, dan tidak ada akun, toko, atau produk yang dibuat.

Harga EAU THERMALE 50ML: harga daftar tetap Rp120.000. Baris impor memakai harga di berkas, yaitu 17 unit di Rp122.000 dan 2 unit
di Rp120.000.

### Cek di server (hanya membaca)

```bash
cd ~/tractivity
alias dc='docker compose --env-file .env -f docker/compose.yml'
dc exec -T db psql -U postgres -d tractivity -c "select a.entity_type, count(*) as jumlah, sum((a.after->>'units')::int) as unit, u.username as atas_nama from audit_log a left join users u on u.id = a.actor_user_id where a.action = 'history.import' and a.reason = 'Data penjualan yang belum tercatat di aplikasi' group by 1, 4"
dc exec -T db psql -U postgres -d tractivity -c "select count(distinct s.id) as transaksi, sum(i.qty) as unit, sum(i.qty * i.unit_price_idr) as nilai from sales s join sale_items i on i.sale_id = s.id where i.unit_price_idr is not null and s.voided_at is null"
```

Perintah pertama: `shift`, 36, 94 (baris `sale` berarti penjualan ditambahkan ke hari yang sudah dibuka DA). Perintah kedua: nilai
36 transaksi, 94 unit, nilai `35364000`. Kedua perintah belum diuji jalan.

## Yang perlu diketahui setelah impor

- Hari impor dihitung sebagai hari kerja aktif walaupun tanpa stok awal.
- Persentase "dibanding periode sebelumnya" di Ringkasan bisa sangat besar selama rentang pembandingnya (jumlah hari yang sama tepat
  sebelum periode yang dipilih) masih sedikit datanya.
- Target rupiah baru dinilai setelah Manager membuat KPI "Nominal transaksi bulanan" dan targetnya
  ([`runbooks/REVISION_10_UPDATE.md`](runbooks/REVISION_10_UPDATE.md), langkah 5).

## Aturan pemilik yang berlaku untuk seterusnya

- Update, migrasi, dan impor tidak membuat atau mengubah akun, kecuali pemilik memintanya.
- Data server yang sudah diinput pengguna tidak boleh terhapus atau terganti oleh update atau impor.
- Data uji coba di laptop tidak ikut ke server.

## Pemeriksaan sebelum rilis 1.4.0 (laptop)

599 tes unit, 1.404 tes integrasi, dan build produksi lulus. Impor dicoba dengan berkas asli di basis data percobaan: Rp 35.364.000,
dan jalankan kedua tidak menambah apa pun. Tes tampilan di peramban tidak diulang untuk 1.4.0 (perubahan di layar hanya teks).
Pemeriksaan keamanan terakhir ada di [`REPORT_FINAL_1.3.0.md`](REPORT_FINAL_1.3.0.md).

## Masih terbuka

| Tingkat | Hal |
|---|---|
| **Tinggi** | Cadangan otomatis hanya tersimpan di server itu sendiri. Salin keluar secara berkala |
| Sedang | Cara kembali ke versi lama belum pernah dicoba di server |
| Rendah | Notifikasi, masuk sidik jari atau wajah, dan mode tanpa sinyal belum dicoba di tablet perusahaan |
| Rendah | Teks Bantuan menyebut hari kerja aktif "dibuka dengan stok awal", padahal hari impor tanpa stok juga dihitung |
| Ditunda | Penjualan Shopee, menunggu persetujuan Guardian (D176) |
