# Pemeriksaan akhir Tractivity 1.3.0 (10 sampai 11 Desember 2026)

Untuk pemilik. Penutup sesi pembaruan: apa yang siap, apa yang sudah diperiksa, apa yang Anda lakukan, dan apa yang masih terbuka.
Tidak ada yang dijalankan di server produksi dan tidak ada yang didorong ke GitHub.

## Ringkasan

1.3.0 siap dipasang. Isinya Revisi 10 (1.1.0 sampai 1.2.0) ditambah impor penjualan yang belum tercatat. Satu-satunya migrasi
dibanding 1.0.0 adalah `0012`: tabel baru untuk harga daftar dan event, satu pilihan metrik KPI baru, dan salinan harga produk ke
tabel harga. Tidak ada baris penjualan, hari kerja, stok, atau akun yang diubah.

## Data penjualan 1 sampai 9 Desember

Berkas: 84 baris, 94 pcs, 36 hari kerja, 8 DA, 12 toko, 14 produk (data pertama 2 Desember). Semua nama berhasil dipetakan; harga di
berkas cocok dengan harga daftar untuk 13 dari 14 produk.

Latihan memakai basis data buangan dengan data "server" buatan dan perintah yang sama persis seperti di server:

| Yang diuji | Hasil |
|---|---|
| Baris yang sudah ada sebelum impor | 126 dari 126 tetap sama persis, 0 berubah atau terhapus |
| Hari yang sudah punya penjualan di aplikasi | Dibiarkan, dilaporkan dengan jumlah di aplikasi dan di berkas |
| Hari yang sudah dibuka DA tanpa penjualan | Penjualan ditambahkan ke hari itu |
| DA tercatat di toko lain pada hari itu | Dilewati dan dilaporkan |
| Akun demo yang tidak dipakai berkas (seperti akun uji) | Tidak menghalangi dan tidak disentuh |
| Dijalankan kedua kali | Tidak membuat apa pun |

Data uji yang Anda buat di komputer ini (termasuk akun `ba.admin`) tidak bisa ikut ke server: paket dibuat dari Git, yang tidak
memuat basis data, dan impor hanya membaca berkas Excel.

Langkah di server: [`runbooks/DECEMBER_SALES_IMPORT.md`](runbooks/DECEMBER_SALES_IMPORT.md).

**Perlu Anda cek di hasil pemeriksaan, sebelum menerapkan:**

1. **EAU THERMALE 50ML.** Berkas memakai Rp 122.000 pada 17 pcs dan Rp 120.000 pada 2 pcs; harga daftar di aplikasi Rp 120.000.
   Aplikasi memakai harga daftar, sehingga total di aplikasi Rp 34.000 lebih kecil dari berkas. Bila harga yang benar Rp 122.000,
   ubah di Data master; perubahan itu berlaku sejak hari diubah, tidak surut.
2. **SUPERMALL KARAWACI** dibaca sebagai GUARD LIPPO KARAWACI (satu-satunya toko Karawaci di daftar).
3. Hari yang muncul di daftar "dibiarkan" atau "terhalang" diselesaikan manual.
4. Baris bertanda "EVENT BOOTH BEAUTY DAYS" diimpor sebagai penjualan biasa. Bila ingin terlihat sebagai event, tambahkan di
   Kalender event; itu tidak dibuat otomatis.

## Pemeriksaan

| Pemeriksaan | Hasil |
|---|---|
| Lint, tipe, aturan proyek | Lulus |
| Tes unit | Lulus (595 pada saat impor selesai; diulang pada setiap commit) |
| Tes integrasi (PostgreSQL sungguhan) | 1.402 tes. Run terakhir: 1.397 lulus; 5 gagal beruntun karena satu tes data contoh melewati batas waktu 10 menit saat laptop memakai baterai, lalu tiga berkas itu diulang sendiri: 14 dari 14 lulus |
| Tes ujung ke ujung (build produksi, HP dan desktop) | 386 lulus, 63 dilewati sesuai rancangan, 1 tes waktu tema gagal sekali lalu lulus saat diulang |
| Build Docker (image aplikasi dan alat) | Berhasil; tidak ada data nyata atau rahasia di dalamnya |
| Rahasia di riwayat Git (gitleaks) | Tidak ada |
| Berkas yang dilacak Git | Tidak ada Excel, data history, `.env`, cadangan, atau akun |
| Pemindaian kode (semgrep, 559 berkas) | 0 temuan |
| OWASP ZAP (baseline dan API, Manager dan DA) | 0 gagal; 4 peringatan informasi pada baseline |
| Schemathesis (135 operasi, 18.926 kasus) | 114 galat 500, semuanya metode `TRACE` (perilaku kerangka, sudah tercatat sejak Revisi 8); selain itu satu galat nyata yang ditemukan di log server dan sudah diperbaiki |
| Dependensi (`pnpm audit --prod`) | 0 tinggi, 5 sedang |

Schemathesis juga melaporkan permintaan yang "seharusnya diterima" atau "seharusnya ditolak" menurut spesifikasi API. Ini perbedaan
antara spesifikasi dan aturan di server (aturan server lebih rinci daripada yang tertulis di spesifikasi); tidak ditinjau satu per
satu pada pemeriksaan ini.

## Diperbaiki dalam pemeriksaan ini

- Pustaka `unzipper` (advisory tingkat tinggi, tidak terjangkau dari aplikasi) diperbarui.
- Tes integrasi yang gagal tergantung urutan (temuan audit nomor 2) dan satu tes ujung ke ujung yang balapan waktu (nomor 7).
- Tiga tes integrasi yang gagal bila dijalankan antara pukul 00.00 dan 03.00 WIB (jam tesnya sekarang dipatok siang hari).
- Galat server saat membuat pertanyaan scorecard atau variabel klasifikasi dengan judul seperti "A?!".

## Sesudah laporan ini: 1.4.0

Impor bisa memakai harga per unit dari berkas (D180, migrasi 0013). Pasang dan dorong `v1.4.0`, bukan `v1.3.0`; catatan rilisnya
di [`releases/v1.4.0.md`](releases/v1.4.0.md).

## Yang Anda lakukan

1. **Dorong ke GitHub.** Commit dulu, lalu tag paling banyak tiga sekaligus (lebih dari itu GitHub tidak membuat peristiwa tag,
   sehingga rilisnya tidak dibuat):

   ```powershell
   git push origin main
   git push origin v1.1.0 v1.1.1 v1.2.0
   git push origin v1.3.0 v1.4.0
   ```

2. **Pasang di server:** [`runbooks/REVISION_10_UPDATE.md`](runbooks/REVISION_10_UPDATE.md) (cadangan, pembaruan, KPI nominal).
3. **Masukkan data Desember:** [`runbooks/DECEMBER_SALES_IMPORT.md`](runbooks/DECEMBER_SALES_IMPORT.md).

## Masih terbuka

| Tingkat | Hal | Saran |
|---|---|---|
| **Tinggi** | Cadangan hanya ada di server yang sama. Bila disknya rusak, data dan cadangan hilang bersama. | Salin cadangan harian ke komputer kantor atau NAS, uji pemulihan sebulan sekali. |
| Rendah | 5 advisory sedang pada `glob` dan `minimatch` (alat build, dan bagian pustaka Excel yang tidak dipanggil aplikasi). | Ikut pembaruan dependensi berikutnya. |
| Rendah | Notifikasi, masuk sidik jari atau wajah, dan mode tanpa sinyal belum dicoba di tablet perusahaan. | 10 menit dengan satu tablet. |
| Rendah | `TRACE` dijawab 500, bukan 405. | Tidak membocorkan apa pun; bisa ditolak di proxy. |
| Info | Penjualan Shopee tetap ditunda sampai Guardian setuju (D176). | |
| Info | Jangan gabungkan cabang Dependabot yang menaikkan TypeScript ke 7. | |
