# Laporan Revisi 1: Retail Tracker

Ditulis 29 Oktober 2026, setelah Tahap 7. Revisi ini menambah dan mengubah di atas `docs/SPEC.md` dan
`docs/REPORT_MVP.md`; tujuan produk tidak berubah (mengukur produktivitas BA, bukan sales order atau manajemen
stok). Semua tahap dikerjakan dan dikomit satu per satu; tidak ada yang di-push.

## 1. Ringkasan

| Pemeriksaan | Hasil |
|---|---|
| `pnpm verify` (aturan, lint, tipe, unit, integrasi di PostgreSQL 18, build produksi) | Lulus: 398 tes unit (sebelumnya 294), 877 tes integrasi (sebelumnya 783) |
| Seluruh e2e (proyek ponsel dan desktop) | Lulus: 215 lulus, 25 dilewati sengaja (tes yang hanya berlaku di salah satu proyek), 0 gagal (sebelumnya 93 lulus) |
| Aksesibilitas (axe, WCAG 2.1 A dan AA) | Bersih di semua halaman, tema terang dan gelap, juga dengan dialog, sheet dan toast terbuka |
| Tabrakan kontrol, teks terpotong, guliran ke samping | Nol, di 8 ukuran layar (320x568 sampai 1920x1080), tema terang dan gelap |
| Elemen yang menempel di ponsel potret | Paling banyak 28 persen tinggi layar (sebelumnya 58 persen di dasbor) |
| Pemindai keamanan | Semgrep, Trivy, gitleaks, `pnpm audit`, OWASP ZAP, Schemathesis dijalankan; 16 temuan diperbaiki (`docs/reports/SECURITY_REPORT.md`) |
| Uji beban k6 pada setahun data | Normal, puncak 5 kali, rendam 30 menit memenuhi semua ambang; lonjakan 10 kali hanya tulis penjualan (393 ms) melewati 300 ms |
| Uji kekacauan di Docker | 17 pemeriksaan lulus setelah 3 perbaikan (`docs/reports/load/chaos.txt`) |
| Alur penuh di tumpukan Docker produksi | 31 langkah lulus, ditambah cadangan dan uji pemulihan (`docs/reports/load/docker-flow.txt`) |
| Ukuran JavaScript awal halaman BA | 225.336 byte, +12,6 persen dari baseline 200.060 (batas +15 persen = 230.069) |

## 2. Status 11 poin pemilik

| # | Poin | Status | Bukti |
|---|---|---|---|
| 1 | Tampilan claymorphism | Selesai | Token clay (`src/styles/tokens.css`, D73), kelas `.clay*`, tanpa `backdrop-filter`; `tokens-clay.test.ts`, `tokens-contrast.test.ts`; gambar clay inline SVG; tangkapan layar `docs/revisi-1/sebelum` dan `sesudah` (8 ukuran, terang dan gelap, 21 halaman); `docs/DESIGN.md` |
| 2 | Filter, tata letak, responsif semua halaman | Selesai | Panel filter 42 persen layar menjadi satu baris dengan sheet atau popover (D76); skala padat dasbor (D78); `fit.spec.ts` (anggaran 28 persen, detektor tabrakan di 8 ukuran x 2 tema) menemukan dan memperbaiki 4 tumpang tindih nyata |
| 3 | Stok awal 0 | Selesai | Akar masalah: tombol minus mati dari keadaan kosong dan 0 tampak seperti "belum dihitung" (D71); tes unit, integrasi (server menerima 0 di semua jalur) dan e2e (campuran, semua 0, stok akhir 0); aturan anomali dengan 0 diuji tiap kombinasi |
| 4 | Nama Retail Tracker | Selesai | D69, D70; ikon baru dari satu SVG (`pnpm icons:generate`); aturan `old-app-name` di `check:rules`; judul halaman, manifest, penerbit TOTP, nama berkas ekspor, OpenAPI, dokumen. Label ikon di layar utama Android belum diuji di perangkat (bagian 5) |
| 5 | Halaman galat dan keadaan khusus | Selesai | 404, 403 (status 403 sungguhan), galat per bagian, gangguan, pemeliharaan, offline, dengan kode galat yang bisa disalin dan tanpa stack (D77); `screens.spec.ts` |
| 6 | Dialog konfirmasi | Selesai | Dialog buatan sendiri (sheet di ponsel), satu kata kerja khusus per aksi, akibat disebut, fokus kembali ke pembuka, Esc membatalkan (D75); aturan `no-browser-dialogs`; `feedback.spec.ts`, `keyboard.spec.ts` |
| 7 | Gerak, hover, transisi, ganti tema | Selesai | Hanya `opacity` dan `transform`; tema diganti di peramban tanpa muat ulang dan tanpa long task di atas 100 ms pada CPU 4x (D72); `theme.spec.ts`, `reduced-motion.spec.ts` |
| 8 | Notifikasi dan umpan balik | Selesai | Toast, dialog sesi berakhir, penjaga perubahan belum disimpan, toast status koneksi, pemberitahuan batas laju dengan hitung mundur (D75, D90) |
| 9 | Pengujian menyeluruh | Selesai, dengan batas di bagian 5 | `docs/TESTING.md`; keamanan, beban, kekacauan, aksesibilitas, papan ketik, gerak berkurang, jaringan lambat |
| 10 | 2FA untuk penggunaan nyata | Selesai | Pendaftaran empat langkah, kode pemulihan bisa disalin, diunduh, dicetak, perangkat tepercaya, serah terima akun (D79 sampai D81); `trusted-devices.test.ts` (20), `two-factor.spec.ts`. Pindai QR dengan aplikasi sungguhan belum diuji (bagian 5) |
| 11 | Perbaiki yang ditemukan di luar daftar | Selesai | Bagian 3 |

## 3. Temuan uji dan perbaikannya

### Tahap 1 sampai 5
- Stok 0: server sudah menerima 0; yang salah ada di layar (D71).
- Pergantian tema tersendat: server action menulis cookie lalu merender ulang halaman dan grafiknya (D72).
- Warna utama pada pil sekunder hanya 4,43:1: dipertegas dan pasangan ditambahkan ke tes kontras.
- Halaman terlarang untuk SPV menjawab status 200 karena `loading.tsx` sudah mengalir: pemeriksaan peran
  dipindah ke layout dasbor (D77).
- Detektor tabrakan menemukan: judul Panel, baris perangkat yang membungkus, tombol mata kata sandi yang lebih
  pendek dari kolomnya, judul grafik. Semua diperbaiki.

### Tahap 6
- **Keamanan** (16 temuan, `docs/reports/SECURITY_REPORT.md`): rumus di ekspor, bom zip, badan tanpa batas, alamat klien,
  tag AES-GCM, tanggal mustahil yang jadi 500 di 8 rute, isian berlebih, sesi tidak diganti saat ganti sandi, tanpa
  batas laju untuk rute berat, nama berkas, zip bernama csv, buka hari ganda bersamaan, npm rentan di citra,
  500 saat basis data mati, header CORP.
- **Ketahanan** (`chaos.mjs`): proses kehabisan memori pada empat unduhan Excel setahun sekaligus (D93); SIGTERM
  menunggu 65 detik lalu dibunuh (D93); API 500 polos saat basis data mati (D93).
- **Pengimpor Guardian**: pemisah CSV salah terpilih bila ada baris judul, "retur" ditolak, tanggal serial Excel dan
  nama bulan tidak terbaca, tidak ada pemilih lembar, tidak ada pemberitahuan baris yang disisihkan (D88).
- **Hari terlewat**: Manager tidak punya cara menutup hari yang terlupa (D89).
- **Anggaran JavaScript BA**: 231.714 byte setelah tahap 5, di atas batas; kamus teks dasbor dipisah (D94).
- **Tes yang rapuh**: tes ganti tema (kini median dari empat pergantian) dan tes hapus tanda hari libur (alasan unik
  per proyek, karena ponsel dan desktop berjalan bersamaan pada hari yang sama) dibuat lebih tahan.

## 4. Angka sebelum dan sesudah

Pengukuran dengan CPU 4x lebih lambat, cache mati, build produksi. Sebelum: 28 Oktober (commit `65288eb`); sesudah:
29 Oktober. Sumber: `docs/revisi-1/baseline-metrics.json`, `after-metrics.json`, `after-fast3g-metrics.json`.

| | Sebelum | Sesudah | Catatan |
|---|---|---|---|
| JavaScript awal, halaman BA (390x844) | 200.060 B | 225.336 B (+12,6%) | Batas 230.069. Sempat 231.714; dibereskan dengan memisah kamus teks dasbor (D94) |
| JavaScript awal, dasbor (1280x800) | 203.624 B | 251.295 B (+23%) | Tidak ada batas untuk dasbor; tambahan: filter, dialog, popover, toast, halaman galat, 2FA |
| Judul halaman BA terlihat | 1.480 ms | 1.321 ms | |
| Long task saat muat, BA | 4 (450 ms) | 3 (349 ms) | |
| LCP, BA | tidak terukur | 1.760 ms | Sebelumnya tidak ada elemen yang dihitung LCP |
| INP (interaksi terlambat), BA | 40 ms | 32 ms | |
| INP, dasbor | 320 ms | 88 ms | |
| Long task total saat berpindah halaman, BA | 5 | 6 | setara |
| Long task total saat berpindah halaman, dasbor | 19 | 19 | setara |
| Long task saat muat, dasbor | 2 (371 ms, terpanjang 232) | 3 (657 ms, terpanjang 322) | **Lebih buruk**: lebih banyak JavaScript untuk diurai pada CPU 4x. Dasbor bukan layar BA; opsi perbaikan: muat popover filter dan dialog secara lambat |
| Dasbor di Fast 3G + CPU 4x | tidak diukur | LCP 1.360 ms, tetapi 12 long task (terpanjang 1,1 detik) dan CLS 0,087 | Tidak ada pembanding; dicatat sebagai keterbatasan |
| BA di Fast 3G + CPU 4x | tidak diukur | judul 2,9 detik, LCP 2,8 detik | |
| Elemen menempel, ponsel potret | 58% (dasbor) | paling banyak 28% | diuji tiap build |
| Ekspor Excel log penjualan, setahun | 5,8 sampai 6,2 detik | 1,1 sampai 1,4 detik | satu kueri, penulis streaming |
| Empat unduhan Excel setahun bersamaan | proses mati (heap penuh) | semua selesai (dua sekaligus, sisanya antre) | D93 |

**Beban** (k6, setahun data, 3.110 hari kerja, 22.863 transaksi; aplikasi, k6 dan PostgreSQL pada satu laptop):

| p95 | Ambang | Normal | Puncak 5x | Lonjakan 10x | Rendam 30 menit |
|---|---|---|---|---|---|
| Tulis penjualan | 300 ms | 67 ms | 84 ms | **393 ms** | 98 ms |
| Layar Hari Ini | 300 ms | 45 ms | 52 ms | 130 ms | 55 ms |
| Endpoint dasbor | 800 ms | 23 ms | 35 ms | 94 ms | 47 ms |
| Ekspor | 5 detik | 0,4 detik | 0,7 detik | 2,3 detik | 1,2 detik |
| Galat | | 0 | 0 | 0 | 0 |
| Memori puncak (RSS) | | 282 MB | 494 MB | 495 MB | 396 MB (heap kembali ke 60 MB: tanpa kebocoran) |

Pencocokan nama Guardian (64 nama uji emas): 38 diputuskan sendiri (34 persis, 4 otomatis), 26 ke orang (41 persen),
**nol salah cocok otomatis**.

## 5. Yang belum diuji (jujur)

- **Tablet BA sungguhan** dengan tema baru, sentuhan, Chrome versi tablet itu, dan cahaya toko. Semua pengukuran
  kecepatan memakai Chromium desktop dengan CPU diperlambat 4x, yang hanya perkiraan.
- **Pindai kode QR 2FA** dengan aplikasi autentikator sungguhan (kode dihitung dari kunci di tes) dan
  **pencetakan kode pemulihan ke kertas** (`window.print` tidak dijalankan di Playwright; hanya CSS cetaknya ada).
- **Cloudflare Tunnel dan Caddy dengan domain sungguhan**: pemilihan alamat klien diuji dengan header, bukan lalu
  lintas sungguhan; penolakan `TRACE` di Caddy hanya divalidasi sintaksisnya.
- **Label ikon di layar utama Android** (apakah "Retail Tracker" terpotong): perlu pemasangan nyata.
- **Beban dari jaringan seluler toko**, dan beban lebih dari 100 penulis (di atas itu satu inti CPU Node menjadi
  hambatan; `docs/SCALING.md`).
- **Pengujian penetrasi manual** oleh pihak ketiga; dan perilaku `docker stop` di Docker Desktop Windows
  (membuat port yang diterbitkan memutus koneksi yang sedang dilayani; diuji dengan `docker kill -s TERM`).
- **Dasbor di jaringan lambat**: 12 long task dan CLS 0,087 pada Fast 3G dengan CPU 4x (bagian 4).
- Hanya proyek Chromium; Firefox dan Safari tidak diuji (tablet BA memakai Chrome).

## 6. Keputusan baru

D68 sampai D94 di `docs/DECISIONS.md`. Ringkas:

| | |
|---|---|
| D68 sampai D70 | daftar toko asli, nama dan ikon |
| D71 | 0 adalah isian sah |
| D72 | ganti tema di peramban |
| D73, D74 | palet clay, navigasi bawah |
| D75 sampai D78 | dialog dan toast, anggaran 28 persen, halaman galat, skala padat dasbor |
| D79 sampai D81 | pendaftaran 2FA empat langkah, perangkat tepercaya, serah terima akun |
| D82, D83 | `TRUSTED_PROXY`, kunci masuk per nama pengguna berbeda |
| D84 sampai D86 | isian berlebih ditolak, unggahan dibatasi, rumus dinetralkan |
| D87, D88 | aturan cocok-otomatis Guardian, pengimpor tahan berkas berantakan |
| D89 | hari terlewat, buka kembali, tutup atas nama BA |
| D90, D91 | pembatas laju, tanpa load balancer |
| D92, D93, D94 | temuan pemindai, temuan uji kekacauan, pemisahan kamus teks dasbor |

Tidak ada dependensi runtime baru. Alat uji dan pindai memakai citra Docker yang dijalankan lokal
(`docs/DEPENDENCIES.md`).

## 7. Tindakan manual untuk pemilik (diperbarui)

1. **Uji di tablet BA sungguhan** (satu atau dua BA, sehari penuh): tema baru, mulai hari dengan stok 0, jual, tutup,
   mode offline (matikan sinyal), ganti tema, dan lihat label ikon di layar utama.
2. **Daftarkan 2FA untuk tiga akun** (dua Manager, satu SPV): masuk, ikuti empat langkah, simpan kode pemulihan di
   dua tempat. Putuskan apakah "Ingat perangkat ini" dipakai (Pengaturan > Keamanan, 14 hari bawaan, 0 untuk mati).
3. **Pasang `TRUSTED_PROXY`** di `.env` server (`cloudflare` untuk Tunnel, `caddy` untuk Caddy), mulai ulang `app`, lalu
   lakukan pemeriksaan di `docs/DEPLOY.md` bagian 4.1.
4. **Jalankan uji pemulihan cadangan** sekali di server (`docs/DEPLOY.md` bagian 10); di Windows pakai
   `MSYS_NO_PATHCONV=1`.
5. **Hapus berkas kredensial** hasil impor (`--credentials-out`, CSV akun baru) setelah dibagikan; berkas itu berisi kata
   sandi sementara.
6. **Bangun ulang citra tiap bulan dengan `--pull`** (`bash docker/ops/update.sh`) agar perbaikan paket Debian masuk.
7. **Pilot**: mulai dengan beberapa BA; pantau halaman Perlu dilihat dan `docker compose logs app`; ulangi
   `bash scripts/load/run.sh peak` bila jumlah pengguna naik jauh (`docs/SCALING.md`).
8. Tinjau `docs/PANDUAN_PENGGUNA.md` (dua halaman A4) dan cetak untuk BA.

## 8. Opsi masa depan (tidak dibangun)

- **Passkey** (WebAuthn) sebagai pengganti kode 2FA di perangkat tepercaya.
- **Replika `app`** di belakang Caddy dengan penghitung batas laju di basis data (`docs/SCALING.md` bagian 4).
- **Notifikasi push** untuk "hari belum ditutup" dan hasil verifikasi.
- **Pemindaian barcode** untuk memilih produk saat menjual (SPEC bagian 13 melarangnya untuk sekarang).
- Memuat popover filter dan dialog secara lambat di dasbor, dan kartu daftar pengganti tabel di ponsel.

## 9. Lokasi artefak

| | |
|---|---|
| Tangkapan layar sebelum dan sesudah | `docs/revisi-1/sebelum/`, `docs/revisi-1/sesudah/` |
| Angka kecepatan | `docs/revisi-1/*-metrics.json`, `baseline.md` |
| Laporan keamanan dan mentahnya | `docs/reports/SECURITY_REPORT.md`, `docs/reports/security/` |
| Hasil beban, rencana kueri, kekacauan, alur Docker | `docs/reports/load/` |
| Cara menjalankan semuanya | `docs/TESTING.md`, `scripts/security/README.md` |
| Skala | `docs/SCALING.md` |
