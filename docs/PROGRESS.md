# Progres

Satu paragraf per tahap, ditulis di akhir tahap setelah typecheck, lint dan tes lulus.

## Tahap 0, audit repo

Repo lama (aplikasi penjualan dan stok) diaudit; hasilnya di `docs/AUDIT_REPO.md`. Kerangka teknis
(Next.js, Drizzle, auth, pembungkus API, PWA, UI dasar, perkakas tes) dipertahankan; seluruh domain
penjualan, stok, promo, permintaan dan target omzet dibuang. Spesifikasi baru disimpan apa adanya
di `docs/SPEC.md`, keputusan awal di `docs/DECISIONS.md`.

## Tahap 1, fondasi

Skema baru (23 tabel) dengan satu set migrasi: batasan waktu tumpang tindih lewat `btree_gist`, pemicu
yang membuat `audit_log` dan `sale_items` hanya bisa ditambah, penjualan hanya bisa di-void, hak akses
peran aplikasi tanpa DELETE pada data kerja. Auth lengkap (argon2id, sesi cookie, penguncian, ganti
kata sandi wajib, TOTP 2FA untuk Manager dan SPV dengan kode pemulihan), pembungkus `route()` yang
menegakkan peran, CSRF, batas laju dan validasi Zod, matriks otorisasi yang menguji setiap rute dengan
setiap peran, pengelolaan wilayah, outlet, produk (31 SKU dari CSV) dan akun termasuk impor CSV,
pengaturan sistem dan log audit. Diverifikasi dengan tes integrasi pada PostgreSQL 18 sungguhan.

## Tahap 2, sisi BA

Layar Hari Ini, mulai hari kerja (pilih outlet, hitung stok awal dari stok akhir terakhir), pencatatan
transaksi per pelanggan dengan batal 5 menit, void beralasan dari Riwayat, selesai hari kerja (stok
akhir mulai kosong), PWA yang bisa dipasang dan antrean offline di IndexedDB dengan `client_uuid`
sebagai kunci idempotensi dan indikator "Menyinkronkan" dan "Semua tersimpan". Waktu kejadian
dipercaya hanya dalam rentang aman. Diuji dengan tes integrasi alur kerja dan tes ujung ke ujung
satu hari penuh, penjualan offline, dan jawaban yang hilang.

## Tahap 3, KPI dan target

Mesin KPI murni (metrik tetap, periode, cakupan BA dan outlet, bobot, batas atas, proporsional
terhadap hari tidak bekerja, skor gabungan, warna status dari pengaturan) dengan versi `valid_from`
dan `valid_to`, aksi massal, salin target dan koreksi surut yang eksplisit dan tercatat. Layar KPI dan
hari libur untuk Manager, kartu Performa untuk BA. Capaian diuji terhadap SQL independen, termasuk
batas bulan, minggu dan hari libur.

## Tahap 4, dasbor

Ringkasan, capaian, penjualan, dan ekspor CSV dan Excel untuk Manager dan SPV: enam analisis wajib
(peringkat BA, outlet, wilayah, produk terlaris per outlet, rata-rata bulanan, tren), panel live
(polling 15 detik), saringan periode, wilayah, outlet dan BA, tabel yang bisa diurutkan, grafik
Recharts yang dimuat malas dengan tampilan tabel, dan label "Sementara (belum diverifikasi)" atau
"Final". Semua angka diuji terhadap SQL.

## Tahap 5, verifikasi dan anomali

Impor laporan Guardian (CSV atau XLSX, pemetaan kolom dengan templat tersimpan, pencocokan nama
dengan konfirmasi dan alias), rekonsiliasi per outlet, produk dan bulan (`terverifikasi = min(klaim,
Guardian)`, rasio per BA dan bulan), tujuh aturan anomali dengan ambang di pengaturan, pekerjaan
berkala tiap 15 menit, dan panel "Perlu dilihat" yang hanya menampilkan. Setiap aturan punya tes.

## Tahap 6, data contoh, pemasangan, penutup

`seed:dummy` (13 akun, 10 wilayah, 25 outlet, 90 hari riwayat dengan pola akhir pekan, hari libur dan
anomali yang sengaja ditanam) dan `purge:dummy` satu perintah. Lapisan ujung ke ujung Playwright pada
build produksi dengan basis data sendiri: masuk dan 2FA, satu hari BA penuh, offline dan jawaban hilang,
dasbor menurut peran, tampilan live, PWA, WCAG 2.1 AA di tema terang dan gelap, tata letak pada empat
lebar dan target sentuh 48 px; lapisan ini menemukan dan memperbaiki halaman yang melebar dari layar
(D63). Docker Compose (db, migrate, app, backup, Cloudflare Tunnel atau Caddy), skrip cadangan harian
14 hari, pemulihan yang aman, uji pemulihan dan pembaruan dengan cadangan lebih dulu, semuanya dicoba
pada tumpukan sungguhan (uji itu menemukan urutan pemulihan yang akan membuka hak ubah riwayat, D62).
Dokumen: `DEPLOY.md`, `PANDUAN_PENGGUNA.md`, `REPORT_MVP.md`, `DECISIONS.md`, arsitektur, model data.

## Revisi 1, Tahap 0 dan 1

Baseline diambil dari build produksi: `pnpm verify` hijau (294 unit, 783 integrasi), seluruh e2e hijau,
420 tangkapan layar di `docs/revisi-1/sebelum/`, JavaScript awal BA 195 KB, INP dasbor 320 ms,
panel filter menutup 42 persen layar ponsel. Bug stok awal 0: tes server ditulis lebih dulu dan
lulus (server selalu menerima 0), jadi akarnya di layar: tombol kurang mati dari keadaan "belum
diisi". Diperbaiki, ditambah penanda "Belum diisi" dan "Kosong" dan tanda "Stok awal 0" di layar Jual
(D71). Nama menjadi Retail Tracker di semua tempat yang terlihat (D69), ikon baru dari satu sumber
SVG (D70). Daftar toko asli dari berkas Excel pemilik diimpor lewat `pnpm master:import` (D68):
18 wilayah, 73 outlet, 4 akun BA (kata sandi sementara tidak disimpan).

## Revisi 1, Tahap 2

Fondasi claymorphism: palet baru, lima token bayangan clay (terang dan gelap), radius, token gerak,
kelas `.clay*` yang hanya menganimasikan opacity dan transform, komponen UI diperbarui, daftar padat
tanpa bayangan, `backdrop-blur` dihapus, ilustrasi clay SVG untuk keadaan kosong, galat dan masuk,
transisi halaman dan `loading.tsx`, navigasi bawah dengan pil bergeser, grafik beranimasi 400 ms.
Pergantian tema kini di peramban saja (D72). Ukur ulang dengan CPU 4x: JavaScript BA 200.060 menjadi
202.263 byte (+1,1 persen, batas +15), long task BA 5 menjadi 2, INP dasbor 320 menjadi 104 ms, LCP
dasbor 800 menjadi 596 ms. `pnpm verify` dan seluruh e2e hijau.

## Revisi 1, Tahap 3 dan 4

Sistem konfirmasi dan toast sendiri (tanpa dependensi baru) dipasang di semua aksi penting, keluar
akun yang membaca antrean offline, dialog sesi berakhir, penjaga perubahan belum disimpan, toast status
koneksi, dan aturan yang melarang dialog bawaan peramban (D75). Panel filter yang menutup 42 persen
layar diganti satu baris dengan lembar atau popover, bar atas meluncur pergi saat menggulir, dan
anggaran 28 persen diuji pada empat ukuran ponsel (D76). Halaman 404, 403, galat per segmen,
gangguan, pemeliharaan dan offline (D77). Skala padat untuk dasbor, kartu dan filter yang tidak
saling menimpa, label bar bawah yang tidak bertumpuk, tabel dengan kolom pertama menempel (D78).
Dua jaring pengaman baru di `tests/e2e/fit.spec.ts`: anggaran elemen menempel dan detektor tabrakan
(kontrol saling menimpa, teks di bawah kontrol, teks meluap atau terpotong, guliran ke samping) pada 8
ukuran layar untuk 17 halaman. `pnpm verify` dan seluruh e2e hijau.

## Revisi 1, Tahap 5

Pendaftaran 2FA kini empat langkah dengan penanda langkah, kunci yang bisa disalin dan kode pemulihan
yang bisa disalin, diunduh atau dicetak (tombol selesai baru aktif setelah dicentang, D79). Perangkat
tepercaya: kotak "Ingat perangkat ini selama N hari" di langkah kode, tabel `trusted_devices` (migrasi
0003, hanya hash token, tidak pernah dihapus), cookie `uriage_device`, pengaturan `trusted_device_days`
(bawaan 14, 0 mematikan), pencabutan otomatis saat kata sandi, 2FA, peran atau status akun berubah,
daftar dan pencabutan di halaman akun, semuanya diaudit (D80). Serah terima akun: "Salin petunjuk
login" dan unduh CSV akun baru dengan sel yang dinetralkan dari rumus (D81); status 2FA di daftar
pengguna memakai ikon, warna dan kata. Tes baru: 20 tes integrasi (`trusted-devices.test.ts`: cookie,
hash, akun lain, token palsu atau kedaluwarsa, fitur dimatikan, kode pemulihan, IDOR, pencabutan
otomatis, audit), unit handover, e2e `two-factor.spec.ts` dan alur pendaftaran bertahap di
`auth.spec.ts`. Yang belum bisa diuji di sini: pemindaian QR dengan aplikasi autentikator sungguhan di
ponsel (kodenya dihitung dari kunci di tes) dan pencetakan ke kertas (`window.print` tidak dijalankan
di Playwright; hanya CSS cetaknya yang ada).

## Revisi 1, Tahap 6

Pengujian, keamanan, ketahanan dan temuan evaluasi. **Keamanan**: audit alamat klien (`TRUSTED_PROXY`,
D82, D83), isian berlebih ditolak (D84), unggahan dan badan permintaan dibatasi sebelum dibaca penuh
(bom zip, batas sel, nama berkas; D85), rumus di CSV dan Excel dinetralkan (D86), sesi baru setiap ganti
kata sandi, pembatas laju terpusat dengan hitung mundur di layar (D90), 26 tes keamanan integrasi
(IDOR lintas BA, SPV terhadap Manager dan SPV, kirim ganda, waktu masuk, header palsu) dan e2e header, XSS dan
CSRF. Pemindai lokal: Semgrep, Trivy, gitleaks, `pnpm audit`, OWASP ZAP (baseline dan API sebagai Manager dan
BA) dan Schemathesis; hasilnya menemukan dan memperbaiki 16 hal (tanggal mustahil yang menjadi 500 di
delapan rute, tag AES-GCM yang boleh dipotong, npm rentan di citra, dan lain-lain), tercatat di
`docs/reports/SECURITY_REPORT.md` (D92). **Beban dan ketahanan**: `pnpm load:prepare` (setahun data),
k6 normal, puncak, lonjakan dan rendam 30 menit semua memenuhi ambang kecuali tulis penjualan pada lonjakan
100 penulis (D91), rencana kueri (tanpa indeks baru), ekspor Excel setahun dari 6 ke 1,1 detik dan tidak lagi
membuat proses kehabisan memori saat empat orang mengunduh bersamaan (penulis streaming dan pintu masuk dua
sekaligus), API menjawab 503 ramah saat basis data mati, penutupan halus saat SIGTERM (keluar 143 setelah
permintaan selesai), batas sumber daya kontainer. Uji kekacauan di Docker (basis data dimatikan, aplikasi
dimatikan paksa, jam perangkat salah, ketukan ganda): 17 pemeriksaan lulus (`docs/reports/load/chaos.txt`).
**Temuan evaluasi**: kumpulan uji emas pencocokan nama Guardian (64 nama, nol salah cocok otomatis; D87),
pengimpor yang tahan berkas berantakan (D88), hari yang lupa ditutup dan "Tutup atas nama BA" (D89),
outlet bawaan diuji. **Kualitas antarmuka**: detektor tabrakan juga pada tema gelap, tes papan ketik,
`prefers-reduced-motion`, emulasi jaringan lambat pada `tools:perf`. Belum diuji: Cloudflare Tunnel atau
Caddy sungguhan, tablet BA sungguhan, dan pindai QR dengan aplikasi autentikator sungguhan.


## Revisi 2: Tractivity, persiapan pilot test (D95 sampai D104)

Setelah demo ke Manager dan SPV. **Merek dan tampilan**: nama Tractivity (satu sumber, aturan `check:rules`),
logo perusahaan hijau dan putih, ikon PWA dari burung logo, hijau #17A57F dengan kontras AA (teks di atas hijau
memakai hijau tua), dua tema dengan terang sebagai bawaan, halaman masuk dan 2FA diringkas, gerak halus dan
skeleton, filter dasbor di dalam halaman (tidak melayang). **Fitur**: nama dan HP pelanggan pada penjualan (boleh
dilewati, hanya Manager membaca nomor, tidak masuk log audit), Data Traffic oleh BA (revisi, dengan jam diambil
dan dicatat) dan dasbor corong untuk Manager dan SPV, cek stok toko oleh SPV dengan status restock di dasbor
Manager, layar Performa BA dan Capaian dirancang ulang, ekspor lengkap Manager (Excel satu berkas 16 lembar atau
per jenis, hanya Manager untuk data pribadi). **Data**: empat tabel hanya tambah (migrasi 0004), metadata
`captured_at`, `recorded_at`, `recorded_by`, `late` pada tiap catatan lapangan, antrean offline BA membawa
pelanggan dan Data Traffic. **Pengujian**: 26 tes integrasi lapangan, 8 tes ekspor, tes tahan tanggal untuk data
contoh (14 hari berturut-turut; menemukan dan memperbaiki tanda anomali contoh yang hilang pada hari tertentu),
tes e2e baru untuk alur pelanggan, traffic, stok dan ekspor, serta penyesuaian tes lama (dua tema, filter di
halaman, kartu capaian). `lint.mjs --app` taste-skill: 0 FAIL. gitleaks bersih. Belum dijalankan: Strix (butuh
kunci LLM dan keputusan pemilik), Semgrep, Trivy, ZAP, Schemathesis dan uji beban untuk rute baru. Rincian:
`docs/REPORT_REVISI_2.md`.


## Revisi 3: pilot dengan data nyata (D105 sampai D119)

Satu hari sebelum pilot dengan pengguna sungguhan. **Data**: `pnpm pilot:init` memuat 31 SKU, 18 wilayah, 73 outlet,
4 BA, Manager Ari Sulistianti dan SPV "John Doe" dari berkas Excel pemilik tanpa data demo (penjualan, KPI dan target
kosong); basis data pengembangan direset; kata sandi sementara ke `secrets/` (diabaikan git). **Nama**: semua nama
internal menjadi tractivity (basis data, peran, Docker, cookie, header, cadangan, penerbit autentikator). **Tampilan**:
Fredoka dan Quicksand, satu sistem warna mint dengan kontras teruji di dua tema, dropdown dan kalender buatan sendiri,
tabel 20 baris, kerangka berbentuk isi, bilah progres, `PageHeader` dan `Section` di semua halaman, kontrol dashboard
satu tinggi, kotak centang seragam, logo hanya burung dan nama, dashboard tanpa header di laptop (sakelar tema di
bawah logo, menu aksi baris tabel), grafik garis lurus dengan periode berjalan putus-putus, corong Data Traffic
bernama. **Fitur**: Ctrl K, halaman Bantuan, panel Langkah awal, Excel baku dengan lembar Info, kepala cetak.
**Pengujian**: 446 unit, 985 integrasi, 246 e2e lulus (ponsel dan desktop), tes tautan dan kontrol baru, alur akun nyata
di peramban. Belum dijalankan: Strix, Semgrep, Trivy, ZAP, Schemathesis, uji beban baru, tablet dan Tunnel sungguhan.
Rincian: `docs/REPORT_REVISI_3.md`.

**Verifikasi sebelum pilot (10 November)**: tumpukan produksi Docker diuji sungguhan (build, migrasi, cadangan, uji pemulihan,
data nyata lewat `tools`), pemasang `install.sh` dan pemeriksa `doctor.sh` ditambah (shellcheck bersih), pemindaian
gitleaks, Semgrep, Trivy, ZAP dan Schemathesis dijalankan (satu 500 nyata diperbaiki, D122), lembar QA pilot dibuat
(`pnpm qa:sheet`, 84 kasus). Unit 448, integrasi 986, e2e 245 lulus. Laporan: `docs/REPORT_VERIFIKASI_PILOT.md`.

**Revisi 4 (12 November)**: peran Superadmin, stok realtime dan saran pemindahan, scorecard dengan foto, penyusun klasifikasi toko,
aktivitas, shift kerja, dua catatan Data Traffic, Poppins dan perbaikan GSM, tautan WhatsApp administrator di halaman galat,
`pilot:update` dan `seed:qa`, standar repositori (README, CONTRIBUTING, SECURITY, CHANGELOG, CI). Keputusan D125 sampai D136.
**Pengujian**: 477 unit, 1.191 integrasi, e2e 283 lulus dan satu tes waktu tugas panjang tema yang masih marginal. Belum dijalankan:
pemindai keamanan ulang, uji beban, CI, server Ubuntu, tablet. Rincian: `docs/REPORT_REVISI_4.md`.

**Revisi 6 (12 November)**: halaman Wawasan untuk SPV, Manager, dan Superadmin (`/dasbor/wawasan`, `/api/v1/insights`), panel
tren scorecard di Ringkasan, dan pemeriksaan responsivitas semua peran di 12 ukuran dengan perbaikan sasaran sentuh dan angka
kartu yang meluap. Keputusan D142 sampai D145. Rincian dan hasil pengujian: `docs/REPORT_REVISI_6.md`.

**Revisi 7 (16 November)**: tema terang menolak peramban yang menggelapkan halaman (`only light`, dengan tes mode gelap paksa), notifikasi
dorong atas izin pengguna (kartu Akun, ajakan, tugas tiap menit, enam jenis, tiga tabel baru, migrasi 0007, kunci VAPID di pemasang),
pemolesan (lint, `uuid`, saklar 48 px, lembar QA 120 kasus) dan `docs/PERINTAH.md`. Keputusan D146 sampai D148.
**Pengujian**: 497 unit, 1.292 integrasi, 347 e2e lulus. Belum dijalankan: notifikasi tampil di HP sungguhan, Samsung Internet,
pemindai keamanan ulang, uji beban, CI, server Ubuntu. Rincian: `docs/REPORT_REVISI_7.md`.

**1.3.0 (10 December, D179)**: sales of days after the launch that were never recorded can be imported from a file on the live server,
adding rows only (`pnpm history:sales --late-entry`, runbook `docs/runbooks/DECEMBER_SALES_IMPORT.md`). Rehearsed on a throwaway
database with stand in server data and the real December file: every existing row identical afterwards, a second run added nothing.
Not run against the production server; the owner runs it. Report: `docs/REPORT_FINAL_1.3.0.md`.

**1.4.0 (11 December, D180)**: an imported sale line can keep the price per unit of its file (`--file-prices`, migration 0013); the
list price is unchanged. Rehearsed with the December file on a throwaway database: Rp35.364.000, equal to the file.
