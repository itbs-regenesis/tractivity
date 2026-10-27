# Laporan MVP

Aplikasi pengukuran produktivitas BA Uriage di outlet Guardian. Semua tahap 0 sampai 6 dari
`docs/SPEC.md` selesai. Dokumen ini berisi: fitur yang selesai, bukti pengujian, keputusan dan
asumsi, batasan yang diketahui, hal yang belum diuji, tindakan manual untuk pemilik, dan langkah
berikutnya.

## 1. Fitur yang selesai

### BA (tablet, Android Chrome)
- Masuk dengan nama pengguna dan kata sandi, ganti kata sandi wajib saat pertama kali, lihat dan
  keluarkan perangkat sendiri.
- **Hari Ini**: status hari kerja, unit dan transaksi, ringkasan performa, tombol utama menetap di
  bawah.
- **Mulai hari kerja**: pilih outlet (yang dipakai BA lain hari ini terkunci), hitung stok awal 31 SKU
  per range, angka awal dari stok akhir terakhir di outlet itu, "Sama seperti kemarin", "Isi sisanya 0".
- **Catat penjualan** per pelanggan (cari produk, saring per range, atur jumlah, maksimal 50 per
  produk), waktu server tercatat otomatis, **Batalkan** selama 5 menit tanpa alasan.
- **Riwayat** hanya baca per hari (stok awal, stok akhir, transaksi), void beralasan pada hari yang sama.
- **Selesai hari kerja**: stok akhir mulai kosong, konfirmasi, penjualan terkunci.
- **Performa saya**: kartu hari ini, minggu ini, bulan ini dengan capaian, target, persen, warna dan
  kata status, serta skor gabungan. Tanpa peringkat dan tanpa nama BA lain.
- **Offline**: antrean di IndexedDB, kirim berurutan, kunci idempotensi `client_uuid`, indikator
  "Menyinkronkan", "Offline, N menunggu terkirim", "Semua tersimpan", item yang ditolak server tetap terlihat.
- Aplikasi bisa dipasang ke layar utama (PWA), halaman offline, hanya berkas build yang disimpan di cache.

### Manager dan SPV (tablet sampai desktop)
- **Ringkasan**: unit, transaksi, unit per transaksi, hari aktif, perbandingan dengan periode sebelumnya,
  panel **Hari ini live**, peringkat BA, outlet dan wilayah, produk terlaris (per outlet juga),
  rata-rata unit per hari aktif tiap bulan, tren harian, mingguan, bulanan. Saringan periode, wilayah,
  outlet, BA. Label "Sementara (belum diverifikasi)" atau "Final".
- **Capaian**: tabel skor gabungan dan capaian tiap KPI per BA, bisa diurutkan, rincian per BA.
- **Penjualan**: log semua transaksi, ekspor CSV dan Excel (peringkat dan log).
- **Perlu dilihat**: tujuh jenis tanda (stok bertambah, klaim melebihi selisih stok, transaksi
  beruntun, di luar jam, sinkron tertunda, BA jauh di atas rata-rata, hari tidak ditutup), tandai
  dilihat atau abaikan. Hanya tampilan, tanpa keputusan otomatis.
- **Verifikasi Guardian**: lihat hasil rekonsiliasi dan rasio terverifikasi per BA dan bulan.
- **Pengguna**: SPV mengelola akun BA saja; Manager semua akun. Reset kata sandi (tampil sekali), impor
  BA dari CSV, nonaktifkan.
- Hanya Manager: KPI dan target (versi, salin, koreksi surut), hari tidak bekerja, impor laporan
  Guardian, data master (wilayah, outlet, produk, impor CSV), pengaturan ambang, koreksi atau tambah
  penjualan dan stok, reset 2FA, log audit.
- 2FA TOTP wajib untuk Manager dan SPV, dengan kode pemulihan.

### Pemasangan
- Docker Compose: db, migrasi satu kali, aplikasi, cadangan harian (14 hari), Cloudflare Tunnel atau
  Caddy; pemeriksaan kesehatan; log terstruktur berotasi; skrip cadangan, uji pemulihan, pemulihan
  yang aman, dan pembaruan dengan cadangan lebih dulu. Panduan lengkap di `docs/DEPLOY.md`.
- `seed:dummy` (13 akun, 10 wilayah, 25 outlet, 90 hari riwayat dengan anomali tertanam) dan
  `purge:dummy` satu perintah. Berkas contoh laporan Guardian: `docs/contoh_laporan_guardian.csv`.

## 2. Bukti pengujian

| Lapisan | Hasil |
|---|---|
| `pnpm verify` (aturan, lint, tipe, unit, integrasi, build produksi) | **lulus (keluar 0)** |
| Tes unit | 294 lulus |
| Tes integrasi (PostgreSQL 18 sungguhan, peran produksi) | 783 lulus, termasuk matriks otorisasi setiap rute dikali setiap peran |
| Tes ujung ke ujung (build produksi, ponsel dan desktop) | 93 lulus dan 1 dilewati sengaja (target sentuh hanya diukur pada proyek ponsel) |
| Docker (tumpukan sungguhan di Docker Desktop) | gambar terbangun, migrasi, `ready`, Manager pertama, masuk, cadangan, uji pemulihan, pemulihan penuh, pembaruan aman: semuanya dicoba dan lulus |

Yang dicakup ujung ke ujung: masuk, kata sandi salah, penguncian, ganti kata sandi wajib, 2FA (masuk
dengan kode dan pendaftaran dari nol), akses menurut peran (halaman dan API 403), satu hari BA penuh
(mulai, jual, batal, performa, selesai, void dari riwayat), penjualan offline yang terkirim setelah
sinyal kembali, jawaban server yang hilang (tersimpan sekali), kirim ganda dengan `client_uuid` sama,
semua halaman dasbor untuk Manager dan SPV, tampilan live, ekspor, PWA, axe WCAG 2.1 A dan AA di
tema terang dan gelap, tidak ada guliran ke samping pada lebar 320, 768, 1024 dan 1366, target sentuh
48 px, dan setiap uji gagal bila ada galat konsol, pelanggaran CSP, atau permintaan ke luar.

Lapisan ujung ke ujung menemukan dan memperbaiki: halaman yang melebar dari layar (tiga penyebab,
D63), kontras baris yang dibatalkan, tombol "Keluarkan" di bawah 48 px. Uji Docker menemukan bahwa
pemulihan cadangan yang naif membuka hak ubah riwayat bagi aplikasi (D62), kini diperbaiki dan diperiksa
otomatis.

## 3. Keputusan dan asumsi

Semua tercatat di `docs/DECISIONS.md` (keputusan, alasan, cara mengubah). Yang paling berpengaruh:

- Tumpukan lama dipertahankan, domain lama dibuang, satu set migrasi baru (D1, D2).
- Tanggal hari kerja dari waktu kejadian dalam rentang aman, bukan waktu server (D11).
- Koreksi Manager = void ditambah penjualan pengganti dalam satu transaksi (D13).
- KPI dan target berversi, tidak pernah menulis ulang periode yang lewat (D15, D58).
- Stok akhir mulai kosong supaya pemeriksaan anomali berarti (D51).
- Kode TOTP hanya sekali pakai (D54).
- Grafik Recharts dimuat malas, hanya di dasbor (D5).
- Cloudflare Tunnel sebagai pintu masuk utama (D65), pemulihan yang aman (D62).

## 4. Batasan yang diketahui

- **Satu BA per outlet per hari** (sesuai spesifikasi). Outlet ramai dengan dua BA tidak didukung.
- **Live lewat polling tiap 15 detik**, bukan dorongan server. Cukup untuk 13 pengguna.
- **Waktu Jakarta memakai selisih tetap UTC+7** (Indonesia tidak memakai waktu musim panas).
- Antrean offline hidup di profil peramban: menghapus data situs sebelum "Semua tersimpan"
  menghilangkan catatan yang belum terkirim (dijelaskan di panduan BA).
- **Tidak ada email**: reset kata sandi dilakukan Manager atau SPV dan kata sandi sementara tampil sekali.
- Cadangan disimpan di server yang sama. **Menyalin keluar server adalah tindakan manual**
  (`DEPLOY.md` bagian 10).
- XLSX laporan Guardian dengan beberapa lembar: lembar dengan baris terbanyak yang dipakai.
- Satu peringatan keamanan tingkat sedang diterima: `uuid` lewat `exceljs` (hanya v4 dipakai, D50).
- Tidak ada pipeline CI. Uji ujung ke ujung butuh Docker dan PostgreSQL pengembangan di mesin yang sama.

## 5. Belum diuji

- **Tablet Android sungguhan** dan versi Chrome yang lama. Diuji di Chromium terbaru dengan
  emulasi ponsel; desain menghindari API baru (`light-dark()` sudah diganti, D6) dan Tailwind 4
  menuntut Chrome 111 atau lebih baru. Coba di tablet BA sebelum rilis.
- **Cloudflare Tunnel dan Caddy sungguhan.** Konfigurasi Compose valid dan profilnya terbaca, tetapi
  tidak ada akun Cloudflare atau domain untuk menguji tunnel, dan tidak ada IP publik untuk Caddy.
  Langkah di `DEPLOY.md` mengikuti dokumentasi, tetapi dijalankan pertama kali oleh Anda.
- **Server Ubuntu sungguhan.** Tumpukan diuji di Docker Desktop (Windows, kontainer Linux), bukan di
  Ubuntu. Perintah instalasi Docker mengikuti panduan resmi.
- **Format laporan Guardian yang asli.** Berkas contoh dibuat dari data contoh. Pemetaan kolom
  fleksibel, tetapi laporan asli dengan sel gabungan atau banyak judul mungkin butuh penyesuaian.
- Beban sungguhan: diuji dengan 90 hari riwayat untuk 10 BA (sekitar 5.700 transaksi), bukan data
  satu tahun.
- Waktu pemulihan untuk basis data besar.

## 6. Tindakan manual untuk pemilik

1. **Beli domain** (misalnya `.com`) dan buat akun Cloudflare gratis (`DEPLOY.md` bagian 5.1).
2. **Siapkan server** Ubuntu dan pasang Docker (bagian 1 dan 2).
3. **Atur Cloudflare Tunnel**: buat tunnel, salin token ke `.env`, tambahkan nama host
   `app:3000` (bagian 5.2). Cek CGNAT dulu (bagian 0).
4. **Buat `.env` dengan rahasia sendiri** dan simpan salinannya di tempat aman. Jangan pernah mengubah
   `APP_SECRET` setelah dipakai.
5. **Buat Manager pertama**, ganti kata sandinya, daftarkan 2FA, simpan kode pemulihan (bagian 8).
   Buat Manager kedua.
6. **Ganti semua kata sandi**: akun contoh tidak boleh ada di server nyata, dan jangan jalankan
   `seed:dummy` di sana. Bagikan kata sandi sementara BA satu per satu.
7. **Isi data asli**: 31 SKU, wilayah, outlet (nama asli Guardian), akun BA, KPI dan target, hari
   libur (bagian 9).
8. **Konfirmasi apakah nomor seri unik per unit.** Kolom `serial` dan antarmuka `SaleVerifier` sudah
   disiapkan, tetapi verifikasi per unit menunggu jawaban ini.
9. **Kirim contoh laporan bulanan Guardian yang asli** (satu bulan, tanpa data sensitif) supaya
   pemetaan dan pencocokan nama diuji dengan format sebenarnya.
10. **Atur cadangan di luar server** (salin `backups/` ke komputer lain atau penyimpanan awan) dan
    jalankan **uji pemulihan** sekali (bagian 10).
11. **Coba di tablet BA sungguhan** dengan Chrome yang dipakai di lapangan, termasuk mode offline.

## 7. Langkah berikutnya (cara menambahkan yang sengaja belum dibangun)

### Scan barcode dan verifikasi nomor seri per unit
Titik sambung sudah ada: `products.barcode_ean` (divalidasi EAN-13 saat impor), `products.serial_unique`,
`sale_items.serial`, dan antarmuka `SaleVerifier` di `src/domain/shift.ts` (sekarang `aggregateVerifier`,
verifikasi agregat). Rencana: (1) setelah serial unik dikonfirmasi, buat pemindai di halaman Jual dengan
pustaka pemindai pilihan, dan buka izin kamera hanya untuk halaman itu (D64); (2) simpan serial pada
`sale_items.serial` dan buat tabel kamus serial yang diimpor dari Guardian atau pabrik; (3) tambah
`SerialVerifier` yang menolak serial ganda atau tidak dikenal, dipilih per produk lewat
`serial_unique`; (4) rekonsiliasi per unit menggantikan agregat untuk produk itu; (5) tes seperti
aturan anomali lain.

### Leads, approach, konversi
Tabel baru `approaches` (BA, outlet, hari kerja, waktu, hasil) dan `conversions` yang menautkan ke
`sales`. Layar BA satu ketukan "Tambah approach" di Hari Ini; KPI baru bermetrik `approach_count` dan
`conversion_rate` ditambahkan ke daftar metrik tetap di `src/domain/kpi` (mesin versi, cakupan dan
skor tidak berubah). Dasbor mendapat analisis baru lewat endpoint `analytics/*` yang sama.

### Restock, retur, order, harga transaksi, promo, diskon, persetujuan
Sengaja di luar produk ini. Bila nanti dibutuhkan, tambahkan sebagai modul terpisah dengan tabel
sendiri (buku besar stok bergerak, bukan menimpa `stock_counts`) dan hilangkan aturan
`no-order-features` di `scripts/check-rules.ts` dengan keputusan tercatat. Pemeriksaan stok akhir
saat ini membandingkan hitungan fisik, jadi restock harus dicatat agar anomali "stok bertambah"
tidak salah menandai.

### Notifikasi push dan WhatsApp
Push web: tambah pustaka `web-push`, tabel langganan per perangkat, kunci VAPID di `.env`, dan
pekerjaan yang membaca antrean anomali dan pengingat "hari kerja belum ditutup" (pekerjaan berkala
sudah ada di `src/server/jobs.ts`). WhatsApp: lewat penyedia resmi (WhatsApp Business API) dengan
templat pesan, dipanggil dari pekerjaan yang sama; ini layanan pihak ketiga, jadi butuh keputusan
tersendiri (aturan "tanpa SaaS" di `CLAUDE.md` perlu dikecualikan secara tercatat).

### Lainnya yang masuk akal
CI (build, tes unit, integrasi, ujung ke ujung pada tiap perubahan), pemantauan (Uptime Kuma atau
sejenis ke `/api/ready`), dorongan server (SSE) bila pengguna bertambah banyak, pemulihan kata sandi
lewat email.
