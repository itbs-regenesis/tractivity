# Laporan Revisi 2: Tractivity, persiapan pilot test

Dibuat setelah demo ke Manager dan SPV. Keputusan: D95 sampai D104 di `docs/DECISIONS.md`. Panduan uji untuk
pemilik: `docs/QA_TEST_PLAN.md` (bagian "Tambahan Revisi 2"). Tidak ada dependensi baru.

## 1. Permintaan dan hasilnya

| # | Permintaan | Hasil |
|---|---|---|
| 1 | Nama Tractivity, subjudul Regenesis Retail Productivity Tracker, konsisten, nama sejajar dan di tengah dengan logo di halaman masuk | Selesai. Satu sumber (`src/lib/brand.ts`), aturan `check:rules` menolak nama lama, komponen `BrandLockup` (logo dan nama satu baris, di tengah) |
| 2 | Halaman masuk dan kode autentikasi lebih rapi dan sedikit teks, teks bantu lebih abu-abu dan kecil, bawaan terang, dua tema saja, aksen #17A57F, logo perusahaan di mana-mana, animasi halus dan skeleton, rapikan font dan wadah | Selesai (lihat 2.1) |
| 3 | Filter dasbor tidak melayang | Selesai: filter di dalam halaman, tidak `sticky`, tanpa jendela, berlaku seketika |
| 4 | Pencatatan nama dan nomor HP pelanggan (boleh dilewati) sebelum produk | Selesai (D99) |
| 5 | Dasbor performa per BA lebih rapi | Selesai: layar Performa BA dan layar Capaian Manager dan SPV dirancang ulang |
| 6 | Data Traffic oleh BA, dipantau di dasbor Manager dengan rincian | Selesai (D100) |
| 7 | SPV bisa input stok per toko per SKU, lampu hijau restock ke Manager | Selesai (D101) |
| 8 | Semua data real time dengan metadata kapan diambil dan dicatat | Selesai (D103); dasbor Data traffic dan Stok toko menyegarkan diri tiap 60 detik |
| 9 | Poles UIUX (taste-skill), uji Playwright, uji keamanan (security audit dan strix), perbaiki masalah, ekspor lengkap untuk Manager | Sebagian: lihat bagian 4 dan 5 |

### 2.1 Tampilan
- **Tema**: hanya terang dan gelap, kunjungan pertama selalu terang (juga di perangkat bermode gelap; diuji).
- **Hijau**: `#17A57F` untuk isi tombol dan tanda. Putih di atas hijau itu hanya 3,1:1 (gagal AA), jadi teks di atas
  hijau memakai hijau tua (5,3:1) dan teks hijau di atas permukaan memakai hijau lebih tua (4,9 sampai 5,9:1).
  Tema gelap disesuaikan sendiri (hijau #2EC9A0 di atas hijau gelap netral). Kontras kedua tema diuji otomatis.
- **Logo**: hijau di tema terang, putih di tema gelap; di halaman masuk, bilah atas, sisi dasbor, halaman galat dan
  offline. Ikon PWA, favicon dan Apple memakai burung dari logo. Folder sebenarnya `public/icons/`.
- **Gerak**: fade halaman, daftar naik satu per satu, tema berganti dengan satu transisi, skeleton di tiap layar,
  semuanya mati dengan `prefers-reduced-motion`.
- **Teks bantu** dibuat `text-xs` abu-abu; halaman masuk dan 2FA hanya berisi judul, bidang, tombol dan satu baris.
- Pemeriksa tabrakan (teks keluar kotak, tumpang tindih, geser samping) dijalankan di 4 ukuran ponsel dan 4 ukuran
  lain, kedua tema, termasuk halaman baru. Ia menemukan dua masalah di halaman baru (tab terlalu lebar di 320 px,
  tombol simpan terjepit) yang sudah diperbaiki.

## 3. Data dan alur data
Empat tabel baru, semuanya hanya tambah (hak UPDATE dan DELETE dicabut dan ada pemicu): `sale_customers`,
`traffic_reports`, `stock_visits`, `stock_visit_items` (migrasi `0004_field_data.sql`). Gambar alur ada di
`docs/DATA_MODEL.md`. Ringkasnya: tiap penulisan satu transaksi dengan catatan audit, idempoten dengan
`client_uuid`, membawa `captured_at` (jam perangkat yang dibatasi server), `recorded_at` (jam server, resmi),
`recorded_by` dan `late`. Antrean offline BA kini juga membawa pelanggan dan Data Traffic.

Keamanan data pribadi: nomor HP hanya terbaca Manager (BA melihat versi disamarkan miliknya, SPV hanya statusnya);
nama dan nomor tidak pernah masuk log audit; rumus di nama dinetralkan di berkas ekspor; ekspor pelanggan hanya
Manager dan tercatat dengan penanda data pribadi.

## 4. Ekspor lengkap Manager
`/dasbor/ekspor`: satu berkas Excel berisi 16 lembar (log penjualan dengan pelanggan dan metadata, pelanggan, data
traffic semua revisi, stok toko, hari kerja, stok harian BA, empat peringkat, pengguna tanpa kata sandi, outlet,
produk, KPI, target, log audit), atau tiap jenis Excel atau CSV. SPV hanya bisa data lapangan dan log tanpa pelanggan.
Diuji: semua jenis menjawab untuk Manager, 403 untuk SPV pada jenis Manager saja, BA 403 semuanya, berkas Excel
penuh terunduh dari UI.

## 5. Pengujian

| Lapisan | Hasil |
|---|---|
| Unit | 425 lulus |
| Integrasi (Testcontainers) | 984 lulus, termasuk tes baru `field-data` (26), `exports-full` (8) dan `dummy-days` (data contoh tahan 14 hari berturut-turut) |
| Build produksi | lulus |
| End to end (Playwright, ponsel dan desktop) | Putaran penuh terakhir: 227 lulus, 25 dilewati (sengaja, bergantung proyek), 1 gagal, 1 goyah. Yang gagal adalah satu tes yang bergantung waktu (lihat catatan jujur di bawah); semua tes lain lulus, termasuk `field-data.spec.ts` (alur pelanggan, Data Traffic, stok SPV, ekspor) |
| Aksesibilitas (axe) | Semua halaman termasuk yang baru, tema terang dan gelap, lulus |
| Keamanan | gitleaks: tidak ada kebocoran (92 commit). Semgrep (96 aturan, 368 berkas, termasuk kode baru): 0 temuan. Matriks otorisasi otomatis mencakup semua rute baru (82 berkas rute). `pnpm audit --prod`: 3 temuan sedang, semuanya transitif dan bukan dari revisi ini: `uuid` dan `glob`/`minimatch` lewat `exceljs` (penulis ekspor; tidak dipakai dengan masukan dari luar) dan `glob` lewat alat build Serwist (waktu build saja). `glob`/`minimatch` baru muncul di basis data advisori sesudah laporan Oktober; belum diperbarui karena `exceljs` terikat pada versi lama, dicatat untuk ditinjau |
| Lint taste-skill (`lint.mjs --app`) | 0 FAIL, 23 WARN yang disengaja: bayangan (claymorphism disetujui pemilik, D104), monospace untuk kunci dan kode pemulihan, `padStart` jam, denyut skeleton |

Bug yang ditemukan dan diperbaiki selama putaran ini: data contoh yang mengandalkan tanggal (tanda "sinkron
tertunda" bisa hilang pada hari tertentu, sudah tangguh), pembersihan data contoh yang tidak menghapus penjualan
buatan tangan dari akun contoh, tab dan tombol yang terlalu lebar di ponsel 320 px.

Catatan jujur: tes "ponsel lambat tidak membeku saat tema berganti" (CPU diperlambat 4 kali, median tugas panjang
harus di bawah 100 ms) bergantung waktu. Dijalankan sendirian lulus di ponsel dan desktop; di putaran penuh, dengan
banyak tes lain berjalan bersamaan, mediannya sekitar 100 sampai 105 ms dan gagal di ponsel (goyah di desktop).
Batasnya tidak saya longgarkan. Belum diketahui apakah sebelum Revisi 2 angkanya lebih baik di kondisi yang sama.
Tidak ada pembekuan nyata (tugas terpanjang di bawah 250 ms).

## 6. Yang belum dijalankan atau belum ada
- **Strix**: belum dijalankan. Strix adalah agen pentest berbasis LLM yang butuh kunci API penyedia LLM dan citra
  sandbox Docker, dan mengirim lalu lintas serta temuan ke penyedia LLM itu. Tidak ada kunci di mesin ini, dan
  mengirim data ke layanan luar adalah keputusan pemilik. Cara menjalankannya: lihat `scripts/security/README.md`
  (hanya terhadap server uji dengan data contoh, bukan server pilot).
- **Trivy, ZAP, Schemathesis** terhadap rute baru: belum dijalankan ulang di putaran ini (hasil Revisi 1 di
  `docs/reports/SECURITY_REPORT.md` belum mencakup rute baru). Jalankan sebelum pilot: `pnpm security:trivy`,
  `pnpm load:prepare` lalu `pnpm security:zap` dan `pnpm security:schemathesis`.
- **Uji beban** (`load:prepare`, k6) untuk tabel dan rute baru belum dijalankan. Kueri Data Traffic dan ekspor penuh
  memakai satu kueri per jenis dan batas 100.000 baris per lembar.
- SPV butuh sinyal untuk menyimpan cek stok (tidak ada antrean offline untuk SPV).
- Manager belum bisa mengoreksi Data Traffic BA (tidak diminta).
- Penjualan lama (sebelum pilot) tidak punya data pelanggan: tampil "Tidak dicatat".
- Cloudflare Tunnel atau Caddy sungguhan, tablet BA sungguhan dan pindai QR dengan aplikasi autentikator sungguhan
  masih belum diuji (sama seperti Revisi 1).
- Kunci TOTP yang sudah terdaftar tetap bekerja, tetapi namanya di aplikasi autentikator tetap "Retail Tracker"
  sampai didaftarkan ulang.

## 7. Sebelum pilot minggu depan
1. Jalankan pemindai keamanan di atas dan, bila diinginkan, Strix terhadap server uji.
2. `docker compose ... up -d --build` di server, lalu `pnpm manager:create`; lihat `docs/DEPLOY.md`. Migrasi `0004`
   berjalan otomatis lewat langkah migrasi.
3. Jalankan `docs/QA_TEST_PLAN.md` (bagian Revisi 2) di tablet BA sungguhan dengan sinyal buruk.
4. Hapus data contoh (`pnpm purge:dummy`) sebelum data asli dimasukkan.
