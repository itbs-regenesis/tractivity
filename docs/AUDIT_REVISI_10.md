# Audit Tractivity 1.0.0 (10 Desember 2026)

Audit sebelum Revisi 10, atas permintaan pemilik: **hanya dilaporkan, belum diperbaiki.** Yang diperiksa: versi 1.0.0 yang sedang live
(lint, tipe, tes unit, integrasi, ujung ke ujung), pemindai rahasia dan dependensi, pemindaian statis, dan peninjauan kode dan
pengaturan server (tanpa menyentuh server produksi).

## Ringkasan

Tidak ditemukan bug yang merusak data atau membuka akses ke orang yang tidak berhak. Yang perlu diputuskan ada di bawah, urut dari
yang paling penting.

## Temuan

| # | Tingkat | Temuan | Bukti | Usul perbaikan |
|---|---|---|---|---|
| 1 | Tinggi | **Cadangan hanya ada di server yang sama** (14 hari di `./backups`). Bila disk server rusak, data dan cadangan hilang bersama. | `docker/compose.yml`, `docker/ops/backup.sh` | Salin cadangan harian ke tempat lain (NAS atau komputer kantor) dengan `scp` terjadwal, dan uji restore bulanan. |
| 2 | Sedang | **Tes integrasi bisa gagal tergantung urutan** (3 gagal pada 1.0.0): katalog produk database tes menumpuk melewati batas 500 baris hitungan stok. Hanya tes, bukan aplikasi, tetapi CI di GitHub bisa merah tanpa sebab. | Log `pnpm verify`: 1.336 lulus, 3 gagal (`security.test.ts`, `workplaces.test.ts`) | Tes membuat produk uji dalam keadaan nonaktif, atau database tes dibersihkan per berkas. |
| 3 | Sedang | **Dependensi dengan advisory**: `unzipper` (tinggi, dipakai exceljs hanya untuk pembaca stream yang tidak dipakai aplikasi, jadi tidak terjangkau); `cross-spawn`, `undici`, `glob`, `minimatch` (alat tes dan build, tidak ikut ke server); `esbuild` (server pengembangan). | `pnpm audit` | Perbarui lewat Dependabot atau `overrides`, lalu jalankan ulang tes. |
| 4 | Rendah | **Belum diuji di perangkat asli**: tampilan notifikasi, masuk sidik jari atau wajah di tablet perusahaan, mode tanpa sinyal di Chrome tablet. | Tidak bisa diuji otomatis | 10 menit dengan satu tablet. |
| 5 | Rendah | **Pemindaian OWASP ZAP dan Schemathesis** tidak diulang sejak Revisi 8. | `docs/reports/SECURITY_REPORT.md` | Jalankan `pnpm security:zap` dan `pnpm security:schemathesis` pada akhir pekan. |
| 6 | Info | Filter wilayah di Capaian, peringkat DA, dan Pengguna memakai wilayah utama DA, sedangkan penjualan memakai wilayah toko. Sesuai rancangan D167, tetapi bisa membingungkan untuk DA lintas wilayah. | D167 | Bila membingungkan, filter DA memakai toko kerjanya. |
| 7 | Rendah | **Tes ujung ke ujung `field-data` balapan waktu**: tes tidak menunggu kiriman data traffic kedua sebelum halaman ditutup, jadi kadang gagal di mesin cepat. Aplikasi benar: dengan tunggu tambahan, 5 dari 5 lulus. | Eksperimen lalu dikembalikan | Tambahkan `waitForResponse` di `tests/e2e/field-data.spec.ts`. |
| 8 | Rendah | **Tes kinerja tema** (`theme.spec.ts`, tugas panjang lebih dari 100 ms) kadang gagal saat mesin sibuk, pada 1.0.0 maupun sekarang; lulus saat diulang. Layar Performa DA kini lebih berat karena analisis. | Dua run penuh | Pantau di tablet; bila terasa lambat, analisis dimuat setelah diketuk. |

## Kapasitas

Untuk sekitar 13 pengguna dan 73 toko tidak ada penghambat: pool 10 koneksi, log kontainer diputar (5 x 10 MB), batas memori terpasang.
Halaman yang dihitung ulang setiap dibuka (Stok realtime, Klasifikasi) masih ringan pada ukuran ini.

## Rahasia dan data

Gitleaks pada seluruh riwayat: tidak ada rahasia. Semgrep (TypeScript, Next.js, OWASP) pada 572 berkas: 0 temuan. Berkas Excel, PDF, `.env`, dan data history tidak ikut ke Git maupun ke image.

## Catatan pelaksanaan

Pada run ujung ke ujung versi 1.0.0, 19 tes gagal karena laptop masuk mode tidur di tengah jalan (`ERR_NETWORK_IO_SUSPENDED`). Tes
yang sama lulus pada run berikutnya, jadi bukan temuan aplikasi.
