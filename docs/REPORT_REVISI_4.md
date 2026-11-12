# Laporan Revisi 4: tambahan Manager sebelum pilot

Tanggal 12 November 2026. Keputusan D125 sampai D136 (`docs/DECISIONS.md`). Permintaan Anda ada di `docs/SPEC.md`
(Lampiran A). Ditulis untuk pemilik aplikasi.

## 1. Kesimpulan

Semua delapan kelompok permintaan sudah dikerjakan: stok realtime per toko, scorecard toko, penyusun klasifikasi toko,
peran Superadmin, koreksi GSM (huruf, warna logo, gulir, jam), penyempurnaan tampilan dan sistem, perubahan data
(Sigit Purnomo, Sekti, Dominico Adityo, tiga akun uji, data contoh QA), shift dan dua pertanyaan baru untuk BA, serta
penataan repositori untuk GitHub. Hasil pengujian ada di bagian 8. **Belum diuji**: pemasangan Revisi 4 di server
Ubuntu Anda, jalur WhatsApp dari perangkat sungguhan, CI GitHub (berkas sudah ditulis, belum pernah berjalan), dan
tablet BA sungguhan. Hal yang perlu Anda putuskan atau ketahui ada di bagian 9 dan langkah Anda berikutnya di bagian 10.

## 2. Permintaan dan hasilnya

| # | Permintaan | Hasil | Keputusan |
|---|---|---|---|
| 1a | Halaman stok realtime per toko per SKU untuk memutuskan pemindahan stok | **Stok realtime**: tabel toko, rincian per produk, tampilan Per produk dengan saran pemindahan. Berupa *perkiraan* (hitungan terakhir dikurangi penjualan sesudahnya); pengiriman dan pemindahan stok tidak tercatat | D126 |
| 1b | Scorecard toko oleh SPV sesuai formulir | Semua pertanyaan Anda ada (6 Ya/Tidak, foto planogram, catatan, promosi, foto promosi sampai 5, catatan, traffic weekday dan weekend, penjualan kompetitor per merek). Foto sampai 10 MB, diperkecil di peramban, diperiksa isinya di server. Daftar, rincian, dan penyusun pertanyaan (Manager) | D127 |
| 1c | Semua masukan SPV dan BA terpantau real time, SPV melihat BA, Manager melihat semua | Halaman **Aktivitas** (tiap 15 detik), ditambah halaman yang sudah ada. SPV melihat masukan BA dan masukan SPV sendiri; Manager melihat semuanya | D130 (aktivitas) |
| 1d | Klasifikasi S, A, B, C: buat penyusunnya saja | **Klasifikasi toko**: Manager membuat variabel (diketik atau diukur sistem), kelas, aturan semua/salah satu syarat, nilai manual per toko; hasil dihitung dari data terbaru dengan tombol "Mengapa". Kelas SS contoh Anda dapat dibuat sendiri | D128 |
| 2 | Superadmin | Peran baru, himpunan super dari Manager, halaman **Sistem**, atur kata sandi akun mana pun, sesi, buka kunci akun, percobaan masuk. Saran tambahan di bagian 4 | D125 |
| 3 | Poppins, warna logo `#17a57f`, gulir halus, bilah gulir hijau, jam di sidebar | Poppins (judul, label, kontrol) dipadukan dengan Quicksand (teks) dan angka Montserrat; nama dan burung `#17a57f` di dua tema; gulir halus, bilah gulir hijau, tombol kembali ke atas; jam, hari, tanggal di kanan nama pada sidebar laptop | D131 |
| 4 | Sentuhan akhir UI/UX, baris tabel bergeser, tampilan server mati, tema pertama terang | Lihat bagian 5 | D131 sampai D133 |
| 5 | Sentuhan akhir sistem, fungsi, keamanan; audit dulu | Lihat bagian 6 | D133 sampai D135 |
| 6 | Data: Sekti, Sigit Purnomo, tiga akun admin, Dominico Adityo, 5 sampai 6 data contoh | `pnpm pilot:update` dan `pnpm seed:qa` (bagian 7) | D134 |
| 7 | BA: dua pertanyaan baru di traffic, memilih shift | Shift Pagi/Middle/Siang wajib dipilih; dua isian bebas di Data traffic; muncul di Hari Ini, Riwayat, dasbor, dan ekspor | D129, D130 |
| 8 | Rapikan repositori untuk GitHub, dokumentasi, perkakas kualitas, verifikasi dengan Playwright | Bagian 7 dan 8 | D136 |

## 3. Cara memakai fitur baru (ringkas)

Rincian lengkap ada di `docs/PANDUAN_PENGGUNA.md` ("Baru di Revisi 4") dan halaman Bantuan di aplikasi.

- **Stok realtime** (SPV, Manager, Superadmin): angka stok toko = hitungan terakhir (BA saat buka atau tutup, atau SPV
  saat kunjungan) dikurangi penjualan sesudahnya. Status *Habis* (0), *Menipis* (sesuai batas di Pengaturan), *Aman*.
  Tampilan **Per produk** menunjukkan satu produk di semua toko dan menyarankan pemindahan dari toko berlebih yang
  penjualannya lambat ke toko yang habis. Halaman hanya membaca: tidak ada stok yang diubah.
- **Scorecard**: SPV memilih toko, menjawab, memotret rak dan promosi, mengisi traffic dan penjualan kompetitor menurut
  store manager, lalu menyimpan. Catatan tidak dapat diubah; Manager mengatur pertanyaan, dan catatan lama tetap membawa
  pertanyaan saat itu.
- **Klasifikasi**: tab *Variabel* (hal yang diukur), *Kelas dan aturan* (misalnya SS: "Lokasi = Mall Ciputra" DAN "Pengunjung
  per hari minimal 250" DAN "Penjualan per hari minimal 100"), *Nilai manual* (isi nilai tiap toko), *Hasil*. Toko yang nilainya
  belum ada tidak dimasukkan ke kelas atas dengan tebakan.
- **Shift dan catatan traffic (BA)**: pilih shift sebelum menghitung stok awal; dua isian bebas di Traffic.

## 4. Superadmin: yang ada dan yang saya usulkan

Ada sekarang: menu **Sistem** (versi, waktu hidup, ukuran dan jumlah baris basis data, koneksi, migrasi terpasang,
konfigurasi tanpa rahasia), **Sesi masuk** (semua perangkat yang sedang masuk, dapat dikeluarkan; sesi sendiri tidak),
**Keamanan masuk** (akun yang terkunci dan tombol buka kunci, percobaan masuk terbaru), **Basis data** (tabel terbesar,
berkas cadangan bila terlihat dari aplikasi, jumlah data contoh), dan **Atur kata sandi** pada tiap akun di Pengguna
(kata sandi pilihan atau acak, pemilik wajib menggantinya, semua perangkatnya dikeluarkan, kata sandi tidak masuk log
audit). Log audit dan Aktivitas sudah dapat dibuka. Akun Superadmin tidak terlihat oleh Manager.

Yang sengaja **tidak** ada di aplikasi, dan alasannya:

- **Menghapus data atau menjalankan perintah basis data dari layar.** Peran basis data aplikasi sengaja tidak boleh
  menghapus (catatan penjualan dan audit hanya-tambah). Menghapus data contoh tetap lewat server (`pnpm purge:dummy`),
  supaya tercatat, bisa diperiksa dulu (`--dry-run`), dan tidak mungkin menyentuh data nyata karena salah klik.
- **Mengubah atau menghapus catatan audit.** Dilarang aturan produk dan dicegah pemicu basis data.

Usulan berikutnya bila diperlukan (tidak dikerjakan, perlu keputusan Anda): unduh cadangan dari aplikasi, mode
pemeliharaan yang dinyalakan dari layar, peringatan otomatis (surel atau WhatsApp) saat ada akun terkunci atau
percobaan masuk mencurigakan, dan ekspor log audit per periode.

## 5. Penyempurnaan tampilan (UI/UX)

- **Huruf**: Poppins 500, 600, 700 untuk judul, label, menu, dan tombol; Quicksand untuk teks; angka kolom tetap Montserrat
  (tabular). Fredoka dihapus. Semua dari `public/fonts` (tanpa CDN); total tiga berkas Poppins 23,5 KB.
- **Warna logo**: nama Tractivity dan burung `#17a57f` di tema terang dan gelap. Warna ini hanya 2,7 banding 1 di atas latar
  terang, di bawah batas WCAG untuk teks biasa, tetapi **logo dikecualikan** dari aturan kontras (WCAG 1.4.3). Hanya elemen
  itu yang dikecualikan di uji aksesibilitas; semua teks hijau lain tetap memakai warna yang lulus.
- **Gulir**: gulir halus (mati otomatis bagi pengguna yang meminta gerak berkurang), bilah gulir hijau, tombol panah kembali
  ke atas yang baru muncul setelah halaman digulir, dan ruang bilah gulir dicadangkan di laptop supaya halaman tidak
  melompat saat dialog terbuka.
- **Jam**: waktu, hari, dan tanggal WIB di kanan nama pengguna pada sidebar laptop. Ini jam perangkat dan hanya untuk
  dilihat; tanggal kerja tetap ditentukan server.
- **Baris tabel bergeser pada tombol titik tiga**: penyebabnya menu modal mengunci gulir halaman sehingga bilah gulir hilang
  dan seluruh tabel bergeser selebar bilah itu. Menu kini tidak modal. Tes baru mengukur posisi baris sebelum, saat, dan
  sesudah menu terbuka, serta pergeseran tata letak (`layout-shift`) yang harus di bawah 0,01. Lulus di ponsel dan desktop.
- **Server mati atau galat**: halaman galat, gangguan layanan, pemeliharaan, dan offline, serta kotak galat di dalam layar,
  memuat "Hubungi administrator sistem" yang membuka `https://wa.me/6285708429518` di tab baru dengan sapaan singkat.
- **Tema pertama terang**: sudah menjadi bawaan sejak Revisi 2 dan diuji (perangkat yang bertema gelap tetap mendapat tampilan
  terang). Untuk memastikan, `<meta name="color-scheme">` kini mengikuti tema agar peramban yang menggelapkan halaman
  sendiri tidak ikut campur. Bila Anda masih melihat gelap saat pertama kali, kemungkinan besar peramban itu sudah menyimpan
  pilihan Anda sebelumnya (kuki `theme`); hapus data situs lalu buka lagi.
- **Navigasi**: menu laptop dikelompokkan (Pantau, Toko, Kendali, Kelola, Sistem) karena sudah ada 20 halaman (19 untuk Manager).
- Bahan di folder `skill/` saya pakai sebagai acuan umum (teks khusus, bukan isian pengganti; keadaan kosong dan memuat yang
  bermakna; tidak ada animasi yang berulang tanpa henti). Bentuk bulat dan bayangan claymorphism **tidak** saya ubah karena itu
  keputusan desain Anda (D69). Folder `skill/` tidak dimasukkan ke Git.

## 6. Audit sistem, fungsi, dan keamanan

**Cara**: membaca semua titik masuk teks dan berkas, mengirim muatan berbahaya, mengukur beban dan batas, dan memeriksa
kegagalan yang mungkin.

| Temuan | Tindakan | Bukti |
|---|---|---|
| Semua kueri berparameter (Drizzle); tidak ada penggabungan teks SQL dari masukan | Tidak ada yang perlu diubah. Karakter `%` dan `_` pada pencarian dinetralkan (`likePattern`) | Tes `hostile text`: sepuluh muatan (SQL, ATAU 1=1, `pg_sleep`, XSS, templat, karakter pengganti, Unicode serupa) ke kotak cari Pengguna, Stok realtime, Outlet, Produk, filter log audit, dan isian tersimpan: tidak ada respons 5xx, tabel utuh, peran tidak berubah, teks kembali persis |
| Unggahan foto: nama dan tipe berkas dapat dipalsukan | Isi dikenali dari byte awal (JPEG, PNG, WebP); HTML bernama .jpg ditolak; foto disajikan hanya setelah masuk, dengan `nosniff` dan CSP `sandbox` | Tes integrasi dan e2e |
| Unggahan besar dapat menghabiskan memori proses | Rute unggah memakai gerbang (2 sekaligus, 4 menunggu), batas 6 per menit per pengguna, 60 MB per formulir, 12 foto, nama berkas dipotong 120 karakter | `revision-4` integrasi |
| Tidak ada batas waktu kueri di basis data: satu kueri macet bisa menahan kolam koneksi | `statement_timeout` 30 detik dan `idle_in_transaction_session_timeout` 60 detik pada koneksi aplikasi | `tests/unit/db-client.test.ts` |
| Kotak cari mengirim satu permintaan per ketukan (Pengguna, Data master, Log audit) | Ditunda 300 ms (`useDebouncedValue`) | Dipakai di Pengguna, Stok realtime, dua daftar Data master, dan dua filter Log audit |
| Superadmin: risiko kenaikan hak | Manager tidak melihat dan tidak dapat mengubah akun Superadmin; tidak dapat menonaktifkan atau menurunkan diri sendiri; semua rute `/system/*` hanya Superadmin; kata sandi pilihan tidak pernah dicatat | Tes registri (setiap rute Manager memuat Superadmin) dan tes integrasi |
| Rute baru harus masuk matriks otorisasi | Semua rute baru (25 operasi) ada di registri dan diuji untuk tiap peran | `authorization.test.ts` lulus |
| Pembatas laju | Tinjauan: tulis 120 per menit per pengguna, ekspor 8, unggah 6, kueri berat 120, alamat 900; polling baru (stok 30 detik, aktivitas 15 detik) jauh di bawah batas | Tidak ada perubahan |
| Duplikasi pengiriman | Scorecard idempoten dengan `client_uuid`; pengiriman ulang mengembalikan catatan pertama | Tes integrasi |

**Tidak ditemukan** celah SQL injection atau penyisipan skrip. Hal yang tidak dicakup audit ini: pemindaian ulang dengan ZAP,
Semgrep, dan Trivy (Docker) terhadap kode Revisi 4, dan uji beban ulang. Keduanya dijalankan dengan `pnpm security:*`; hasil
lama di `docs/reports/SECURITY_REPORT.md` berlaku untuk Revisi 3.

## 7. Data, repositori, dan dokumentasi

**Data (`pnpm pilot:update`, `pnpm seed:qa`)**: skrip memeriksa dulu tanpa `--apply`. Mengganti nama SPV placeholder menjadi
Sigit Purnomo (login `sigit.purnomo`, kata sandi dan 2FA tetap), menambah BA Sekti tanpa wilayah (ia melihat "Wilayah belum
diatur" sampai Anda memilihkan wilayah di Pengguna), Manager Dominico Adityo, akun Superadmin (atau menaikkan akun yang ada
dengan `--promote`), dan tiga akun uji `ba.admin`, `spv.admin`, `manager.admin` dengan wilayah `UJI SISTEM` dan tiga toko uji.
`seed:qa` menambah enam hari kerja, penjualan, Data Traffic dengan dua catatan baru, dua kunjungan stok, dan tiga scorecard
(Toko A hampir habis, B berlimpah dan lambat, C di antaranya, sehingga saran pemindahan muncul). **Semua akun uji, toko uji, dan
data contoh bertanda *data contoh*** dan hilang bersama catatannya oleh `pnpm purge:dummy` (diuji, termasuk tabel scorecard).

**Repositori**: `.gitignore` disusun ulang (rahasia, Excel, PDF, Word, cadangan, log, keluaran tes, hasil mentah pemindai,
tangkapan layar bukti); **867 berkas berat atau buatan dilepas dari indeks Git** (tetap ada di disk Anda): daftar harga PDF,
lembar QA Excel, contoh laporan Guardian Excel, 800 lebih tangkapan layar Revisi 1, dan keluaran mentah pemindai. Ditambah
`README.md` baru, `docs/README.md` (indeks menurut pembaca), `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md`, CI GitHub
(`.github/workflows/ci.yml`: aturan, lint, tipe, tes unit, audit paket, build, tes integrasi, uji ujung ke ujung, pemindaian
rahasia), Dependabot, templat PR, dan skrip `pnpm quality` dan `pnpm format:check`. Lint (Biome) dan tipe bersih, tanpa peringatan.

**Peringatan penting sebelum `git push`**: riwayat Git lama **masih memuat** PDF harga Guardian, lembar QA, dan ratusan
tangkapan layar (sekitar 32 MB). Melepas dari indeks hanya mencegah berkas itu ikut commit baru. Bila repositori divisi tidak
boleh memuat berkas-berkas itu sama sekali, dorong dengan riwayat bersih: misalnya buat cabang yatim
(`git checkout --orphan bersih && git add -A && git commit`) dan dorong cabang itu, atau jalankan `git filter-repo`.
Saya tidak mengubah riwayat Anda tanpa izin.

**Dokumentasi diperbarui**: `README.md`, `CLAUDE.md` (peran, perintah, tipografi, status), `docs/SPEC.md` (Lampiran A),
`docs/DECISIONS.md` (D125 sampai D136), `docs/PANDUAN_PENGGUNA.md`, halaman Bantuan di aplikasi, `docs/DESIGN.md`,
`docs/DATA_MODEL.md`, `docs/DEPLOY.md` (bagian 11a: naik ke Revisi 4), `docs/TESTING.md`, lembar QA (23 kasus baru, area R4),
dan laporan ini. Dokumen riwayat (laporan Revisi 1 sampai 3, keputusan D1 sampai D124) tidak diubah.

## 8. Pengujian

| Lapisan | Hasil |
|---|---|
| Lint (Biome), tipe (`tsc`), pemindai aturan | Bersih, tanpa peringatan |
| Unit | 477 lulus (baru: pemindahan stok, scorecard, klasifikasi, batas waktu basis data, indeks rute, OpenAPI) |
| Integrasi (PostgreSQL 18, Testcontainers) | 1.191 lulus (20 baru) |
| Uji ujung ke ujung (Playwright, ponsel dan desktop) | Putaran penuh kedua: 283 lulus, 27 dilewati (khusus satu proyek), 1 flaky, 3 gagal. Dua kegagalan adalah batas waktu tes aksesibilitas yang halamannya bertambah; batas dinaikkan dan dijalankan ulang: lulus (47 lulus). |
| `revision-4.spec.ts` | 33 lulus pada ponsel dan desktop |

**Satu kegagalan tersisa dan belum saya perbaiki**: `theme.spec.ts` "a slow phone does not freeze". Tes ini mengukur tugas panjang saat tema
berganti dengan CPU diperlambat 4 kali; hasilnya 98 sampai 174 ms (batas median 100 ms). Pada putaran penuh ia gagal di ponsel dan
flaky di desktop; terpisah pun sempat 101 ms. Tes ini memang peka terhadap beban mesin, tetapi saya tidak membuktikan bahwa perubahan
saya (huruf, bilah gulir) tidak menambah biayanya. Perlu diukur ulang di mesin yang tenang sebelum dianggap masalah nyata.

Temuan nyata yang tertangkap tes ujung ke ujung dan sudah diperbaiki: rute buka-hari membuang pilihan shift (shift tidak
tersimpan); nama Tractivity ditandai gagal kontras oleh uji aksesibilitas (diperlakukan sebagai logo, bagian 5); angka dan
baris meluap pada layar 320 px dengan huruf yang lebih lebar; tombol kembali ke atas terhitung sebagai bilah menempel.

**Belum dijalankan**: pemindaian ulang ZAP, Semgrep, Trivy, Schemathesis; uji beban; CI GitHub; Docker produksi dan server
Ubuntu Anda; tablet sungguhan.

## 9. Yang perlu Anda ketahui atau putuskan

1. **Stok realtime adalah perkiraan.** Pengiriman Guardian dan pemindahan stok antar toko tidak tercatat di aplikasi, sehingga
   angka bergeser dari kenyataan sampai ada hitungan berikutnya. Halaman menyebutnya. Bila ingin angka yang akurat, perlu
   fitur baru (catat pengiriman dan pemindahan), yang berarti melonggarkan batas "bukan pengelolaan stok" lebih jauh.
2. **Rentang penjualan kompetitor**: daftar Anda `<10 jt`, `15-25 jt`, `25-40 jt`, `>40 jt` melompati 10 sampai 15 jt. Saya
   menambahkan `10-15 jt` agar tidak ada celah; Manager dapat menghapusnya di Atur pertanyaan. Merek ditulis `CETAPHIL` (di
   permintaan `CETHAPIL`) dan ERHA sekali; keduanya dapat diubah Manager.
3. **Login SPV berubah** dari `john.doe` menjadi `sigit.purnomo`; kata sandi tetap. Beri tahu yang bersangkutan.
4. **Akun uji ikut terhapus saat produksi.** Akun `ba.admin`, `spv.admin`, `manager.admin` bertanda data contoh supaya catatan
   ujinya tidak mengotori laporan; `pnpm purge:dummy` menghapusnya. Bila Anda ingin akun uji permanen, catatannya akan
   ikut masuk laporan nyata; sebaiknya buat ulang bila perlu dengan `pnpm pilot:update`.
5. **Akun Superadmin**: `pnpm pilot:update` membuat akun `superadmin` baru. Alternatif: `--promote super-administrator`
   mengubah akun Manager Anda yang sudah ada menjadi Superadmin. Pilih salah satu.
6. **Jam di sidebar** memakai jam perangkat (hanya untuk dilihat). Server tetap penentu tanggal kerja.
7. **Tema gelap di kunjungan pertama**: lihat bagian 5; kemungkinan kuki yang sudah ada di peramban Anda.
8. **Penghapusan data contoh lewat server**, bukan dari aplikasi (bagian 4).

## 10. Langkah Anda berikutnya

1. Jalankan sendiri secara lokal: `pnpm dev:up`, `pnpm db:migrate`, `pnpm seed:dummy`, lalu coba tiap peran.
2. Putuskan riwayat Git untuk GitHub (peringatan di bagian 7), lalu `git push`.
3. Di server: `bash docker/ops/update.sh --pull`, lalu `pilot:update` (periksa dulu), `seed:qa` (opsional), sesuai
   `docs/DEPLOY.md` bagian 11a. Bagikan kata sandi sementara lalu hapus berkas `secrets/akun-revisi-4.csv`.
4. Jalankan `pnpm qa:sheet` untuk lembar QA terbaru (84 kasus lama + 23 kasus Revisi 4), lalu pilot dan QA.
5. Sebelum dipakai sungguhan: `pnpm purge:dummy -- --dry-run`, lalu tanpa `--dry-run`.
