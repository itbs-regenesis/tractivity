# Riwayat perubahan

Format mengikuti [Keep a Changelog](https://keepachangelog.com/id-ID/1.1.0/) dan versi mengikuti
[Semantic Versioning](https://semver.org/lang/id/). Setiap versi adalah tag Git `vX.Y.Z` dengan catatan rilis di
[`docs/releases/`](docs/releases/). Tiap revisi punya laporan lengkap di `docs/` dan keputusan terkait di
[`docs/DECISIONS.md`](docs/DECISIONS.md).

## [Belum dirilis]

Belum ada perubahan.

## [1.4.0] Harga per unit dari berkas impor, 11 Desember 2026 (D180)

### Ditambahkan

- Pilihan `--file-prices` pada impor penjualan: setiap baris menyimpan harga per unit dari berkas, sehingga nilai rupiahnya sama
  dengan berkas walaupun harga daftar berbeda. Harga daftar tidak berubah. Koreksi oleh Manager membawa harga itu ke transaksi
  pengganti.

### Diubah

- Ekspor penjualan bernilai: kolom "Harga daftar (Rp)" menjadi "Harga satuan (Rp)". Bantuan dan catatan di analisis menyebut
  pengecualian untuk penjualan yang diimpor.

### Basis data

- Migrasi 0013: satu kolom baru yang boleh kosong, `sale_items.unit_price_idr`. Data yang ada tidak berubah.

## [1.3.0] Impor penjualan yang belum tercatat, 11 Desember 2026 (D179)

### Ditambahkan

- **Impor penjualan sesudah peluncuran** dari berkas Excel (`pnpm history:sales --late-entry`), untuk hari yang belum tercatat di
  aplikasi. Hanya menambah: hari yang sudah punya penjualan dibiarkan dan dilaporkan; ada mode pemeriksaan tanpa menulis.
- Laporan impor membandingkan nilai di berkas dengan nilai harga daftar di aplikasi.
- Panduan server `docs/runbooks/DECEMBER_SALES_IMPORT.md`.

### Diubah

- Pembaca berkas penjualan juga menerima kolom `NAMA DA`.

### Diperbaiki

- Menambah pertanyaan scorecard atau variabel klasifikasi dengan judul yang hanya berisi satu huruf atau angka (misalnya "A?!")
  tidak lagi gagal dengan galat server.
- Pustaka `unzipper` diperbarui (advisory keamanan, tidak terjangkau dari aplikasi).

## [1.2.0] Grafik mingguan di analisis DA, 10 Desember 2026 (D178)

### Ditambahkan

- **Grafik penjualan per minggu** di analisis DA, di akun DA (Performa) dan di Capaian (Lihat rincian).
- Pilihan periode **3 bulan terakhir**.

### Diubah

- Urutan analisis: ringkasan, grafik mingguan, produk terlaris dan toko, penjualan per hari (terlipat bila lebih dari 14 hari), event,
  riwayat transaksi.

## [1.1.1] Koreksi tampilan Revisi 10, 10 Desember 2026 (D177)

### Diubah

- **Kalender event** kini satu halaman penuh berisi kalender sebulan. Klik tanggal membuka popup tambah event; klik nama event membuka
  popup rincian dengan tombol ubah dan hapus. Daftar toko dipilih di dalam popup.
- **Capaian** menampilkan DA sebagai daftar satu kolom. Rincian terbuka di bawah barisnya, baris nama menempel di atas layar saat
  digulir, dan bisa ditutup dari atas, dari bawah, atau dengan tombol Esc.

## [1.1.0] Revisi 10, 10 Desember 2026 (D172 sampai D176)

Panduan server: [`docs/runbooks/REVISION_10_UPDATE.md`](docs/runbooks/REVISION_10_UPDATE.md).

### Ditambahkan

- **Kalender event dan promo**: DA, SPV, Manager, dan Superadmin mencatat event per toko (centang banyak toko), dengan tanggal, jenis
  promosi, catatan, dan untuk Diskon persen setiap produk (bisa diisi massal). Nama event tampil di bawah tanggalnya. Hanya untuk analisis.
- **KPI Nominal transaksi (Rp)**: jumlah pcs dikali harga daftar pada hari penjualan. Perubahan harga di Data master tidak mengubah hasil lama.
- **Analisis per DA** di layar Performa DA dan di Lihat rincian halaman Capaian: nominal, unit, transaksi, hari kerja, grafik per hari,
  produk terlaris, toko terlaris, event pada periode itu, riwayat transaksi, filter periode, dan unduh Excel.
- **Ekspor baru**: Nominal penjualan (Rp), Capaian DA, Event dan promo, Diskon event per produk.

### Diubah

- Harga acuan di Data master kini bernama Harga daftar (RRP) dan dipakai menghitung nominal.
- Layar Performa DA membuka periode yang punya target (misalnya Bulanan) bila hari ini tidak punya target.

### Migrasi

- `0012_revision_10_events_nominal`: tabel baru (harga, event) dan metrik baru. Tidak mengubah data penjualan.


## [1.0.0] Revisi 9, 30 November 2026 (D167 sampai D170)

Panduan server: [`docs/runbooks/REVISION_9_UPDATE.md`](docs/runbooks/REVISION_9_UPDATE.md).

### Ditambahkan

- **Toko kerja DA**: satu DA bisa bekerja di banyak toko di banyak wilayah. Manager, Superadmin, dan SPV mencentang toko tiap DA lewat
  menu Atur toko kerja di halaman Pengguna; layar Mulai hari kerja hanya menawarkan toko itu, lengkap dengan wilayahnya, dan server
  menolak toko lain. Tanpa toko kerja, DA tetap memakai toko di wilayah utamanya. Migrasi `0011_revision_9_ba_outlets`.
  `pnpm assign:stores` memuat daftar toko dari sheet COVERAGE BA.
- **Impor laporan penjualan DA per bulan** (`pnpm history:sales`): Oktober 2026 menjadi 41 hari kerja dan 65 unit, tanpa harga, tanpa
  hitungan stok, dengan pemeriksaan lebih dulu dan tulis hanya dengan `--apply --backup-done`.
- **Halaman Bantuan baru**: panduan per fitur dengan langkah, arti setiap kolom, rumus setiap angka, contoh, daftar isi, dan pencarian.
  Bagian untuk dasbor menyesuaikan peran.

### Diperbaiki

- Hasil build tidak lagi memuat berkas Excel, `secrets/`, atau `data-history/`, dan build gagal bila salah satunya kembali.
- Keterangan Stok realtime kini benar: pengiriman dan pemindahan yang dicatat ikut dihitung.
- Layar Mulai hari kerja DA tidak lagi menyebut "outlet di wilayah kamu".

## [0.9.0] Revisi 8, 23 November 2026 (D149 sampai D166)

Laporan: [`docs/REPORT_REVISI_8.md`](docs/REPORT_REVISI_8.md) (disusun di akhir revisi).

### Ditambahkan

- **Nama kita dan nama Guardian** untuk toko dan produk (`guardian_name`): layar memakai nama kita, pencocokan laporan Guardian
  memakai nama Guardian. `pnpm master:names` mengisi nama kita dari berkas CSV. Migrasi `0008_revision_8_naming_layer`.
- **Masuk dengan sidik jari atau wajah (passkey)** di perangkat, dan username boleh berupa alamat email. Superadmin bisa mencabut semua
  passkey seseorang. Migrasi `0009_revision_8_passkeys_username`.
- **Batas sesi yang nyata**: sesi berakhir setelah tidak dipakai (bawaan 20 menit) atau setelah lama kerja (bawaan 12 jam), diatur
  Superadmin. Layar memberi peringatan 2 menit sebelumnya.
- **Aplikasi DA terbuka tanpa sinyal**: enam halaman DA tersimpan di perangkat sehingga tablet yang sudah pernah membuka aplikasi bisa
  membuka dan mencatat penjualan tanpa sinyal.
- **Klasifikasi manual**: SPV, Manager, dan Superadmin memilih kelas sebuah toko dengan tangan (halaman Klasifikasi manual, dengan catatan
  dan aksi untuk banyak toko). Hasil aturan tetap terlihat di sebelahnya. Migrasi `0010_revision_8_classification`.
- **Variabel dari data toko** untuk aturan klasifikasi: nama toko, nama Guardian, kota, dan wilayah.
- **Periksa dampak** sebelum menyimpan aturan klasifikasi: berapa toko yang akan berubah kelas dan toko mana.
- **Tabel nilai manual** per toko dan variabel, dengan tempel dari spreadsheet dan pratinjau.
- **Ekspor data untuk SPV**: halaman Ekspor data dan satu berkas Excel berisi data operasional. Data pelanggan, akun, pengaturan, dan log audit tetap hanya untuk Manager; log penjualan SPV tanpa nama dan nomor HP pelanggan. Setiap unduhan dicatat beserta filternya.
- **Notifikasi push jujur**: kartu Notifikasi dan halaman Sistem menyebut apakah push aktif, belum dikonfigurasi, atau kuncinya salah, lengkap dengan alasannya; tombol uji menyebut alasan pesan tidak sampai. `doctor.sh` memeriksa kunci dan container. Panduan: `docs/runbooks/PUSH_NOTIFICATIONS.md`.
- **Tabel yang terbaca**: kolom nama tidak lagi terpotong huruf demi huruf; tabel yang lebar bergeser di dalam kotaknya dengan kolom pertama dan judul tetap terlihat; teks panjang punya "lihat selengkapnya". Dicek otomatis di tiga ukuran layar.
- **Ubah username** (Superadmin): satu akun, alasan wajib dan dicatat; semua perangkatnya keluar dan masuk lagi dengan username baru, sidik jari atau wajah tetap berlaku.
- **Akun peluncuran**: `pnpm launch:accounts` menyiapkan akun Superadmin, Manager, SPV, dan DA dengan nama asli, mengganti nama SPV dan akun pemilik lewat layanan yang sama dengan halaman Pengguna, serta menonaktifkan atau mengaktifkan DA sampai tanggal mulai. Impor history memakai nama Regenesis lebih dulu, dan dua baris libur Desi masuk sebagai hari libur.
- **Stok sebagian**: hari atau kunjungan yang hanya menghitung sebagian dari 31 produk tidak lagi memicu temuan "stok bertambah" atau "klaim melebihi selisih"; produk yang belum dihitung tertulis belum dihitung, bukan Habis.
- **Panduan peluncuran**: `docs/runbooks/LAUNCH_PRODUCTION.md` dan `DA_ONBOARDING_DECEMBER.md`; `MAINTENANCE` kini sampai ke kontainer aplikasi.
- **Libur untuk semua DA** (Manager dan Superadmin) dan baris **Libur** di halaman Aktivitas. Layar DA berkata "Hari ini libur. Hari libur: tidak ada yang perlu diisi". Penjelasan lengkap: `docs/launch/SKEMA_HARI_LIBUR.md`.

### Diubah

- Istilah **DA (Derma Advisor)** menggantikan BA di semua teks yang dibaca pengguna. Kode internal tetap `BA`.
- **Dua faktor (2FA) dihapus**: login memakai kata sandi atau passkey saja (D151).
- Penjelasan "Mengapa" pada klasifikasi memberi satu kalimat jawaban, alasan per aturan yang tidak cocok, dan "Cara kerja klasifikasi";
  kegagalan menggambar tidak lagi menjatuhkan seluruh halaman.
- Ekspor klasifikasi memuat kelas manual, hasil aturan, dan catatan.

### Diperbaiki

- **Impor laporan Guardian** menyebut apa yang dicari (bulan, baris judul, bulan yang ditemukan) saat tidak ada baris yang cocok, dan membaca
  berkas CSV UTF-16 atau Windows 1252 serta tanda kutip yang tersesat.
- **Penjualan offline** tidak lagi gagal dengan halaman "offline": halaman DA dilayani dari penyimpanan perangkat.
- Sesi tidak lagi bertahan 30 hari: berakhir menurut batas di atas.
- **Data traffic**: pertanyaan DA kini "Berapa orang yang masuk ke lorong derma skincare". Angka lorong dari data history (1 sampai 22 November, yang tidak pernah ditanyakan) tampil "Tidak tersedia", bukan nol, di dasbor, persentase, dan ekspor.
- **Hari libur**: hari libur yang tetap dikerjakan DA tidak lagi mengurangi target; hari libur yang sudah lewat kini wajib beralasan jelas (minimal 5 huruf) dan dicatat sebagai mundur.

## [0.8.0] Revisi 7, 16 November 2026 (D146 sampai D148)

Laporan: [`docs/REPORT_REVISI_7.md`](docs/REPORT_REVISI_7.md).

### Ditambahkan

- **Notifikasi dorong** (Web Push, atas izin pengguna): pengingat mulai kerja dan tutup hari untuk BA; BA belum mulai, temuan baru,
  dan scorecard rendah untuk staf. Kartu Notifikasi di Akun, ajakan di layar awal, kunci VAPID (`pnpm push:keys`,
  `docker/ops/push-keys.sh`, otomatis di `install.sh`), tabel `push_subscriptions`, `notification_prefs`, `notification_log`
  (migrasi `0007_notifications`), rute `/api/v1/notifications/*`.
- `docs/PERINTAH.md`: panduan perintah untuk menjalankan, menguji, dan memeriksa.
- Kasus QA area R7 (lembar QA kini 120 kasus).

### Diperbaiki

- Tema terang tidak lagi digelapkan oleh peramban dengan mode "gelapkan konten web" (`color-scheme: only light`), dengan tes yang
  menyalakan mode itu.
- `pnpm lint` bersih lagi; peringatan `uuid` pada `exceljs` ditutup; tes warna radio tidak lagi membaca di tengah transisi.

## [0.7.0] Revisi 6, 12 November 2026 (D142 sampai D145)

Laporan: [`docs/REPORT_REVISI_6.md`](docs/REPORT_REVISI_6.md).

### Ditambahkan

- Halaman **Wawasan** (`/dasbor/wawasan`, `GET /api/v1/insights`) untuk SPV, Manager, dan Superadmin: tren skor scorecard
  (garis, dengan wilayah pembanding), pertanyaan paling sering gagal, toko menurut skor, aktivitas kompetitor, corong traffic,
  kesehatan kunjungan. Panel skor scorecard di Ringkasan.

### Diperbaiki

- Responsivitas semua peran: angka kartu yang meluap di kartu sempit; tab, tombol segmen, tombol halaman, dan tag kompetitor
  BA diperbesar ke sasaran sentuh yang cukup. Pemeriksa tabrakan kini 12 ukuran untuk BA, Manager, SPV, dan Superadmin.

## [0.6.0] Revisi 5, 12 November 2026 (D137 sampai D141)

Laporan: [`docs/REPORT_REVISI_5.md`](docs/REPORT_REVISI_5.md).

### Ditambahkan

- `pnpm seed:pilot` dan `pnpm seed:production` (dua seed data).
- Pencatatan pengiriman dan pemindahan stok yang ikut menghitung Stok realtime; halaman Kunjungan toko dengan peringatan;
  tren skor scorecard; tag aktivitas kompetitor; ekspor Scorecard, Pengiriman dan pemindahan, Stok realtime, Klasifikasi;
  unduh cadangan untuk Superadmin.

### Diperbaiki

- Kolom tabel yang saling menimpa, nomor pertanyaan scorecard dari 1, daftar pilihan hitam bawaan peramban, tanda radio
  dan kotak centang putih, kartu penjualan Uriage di atas pada Traffic BA, gulir vertikal sendiri pada tabel.

### Migrasi

- `0006_revision_4_movements_tags`: `stock_movements` (hanya-tambah) dan `traffic_reports.competitor_tags`.

## [0.5.0] Revisi 4, 12 November 2026 (D125 sampai D136)

Laporan: [`docs/REPORT_REVISI_4.md`](docs/REPORT_REVISI_4.md).

### Ditambahkan

- Peran **Superadmin** (himpunan super dari Manager): halaman Sistem (kondisi aplikasi dan basis data, sesi
  masuk, kunci akun, percobaan masuk, data uji, cadangan) dan pengaturan kata sandi akun mana pun.
- Halaman **Stok realtime**: perkiraan stok tiap toko per produk, status Habis, Menipis, Aman, tampilan per
  produk, dan saran pemindahan stok dari toko berlebih ke toko yang habis.
- **Scorecard toko** untuk SPV dengan formulir pemilik, foto planogram dan promosi, daftar dan rincian
  catatan, serta penyusun pertanyaan untuk Manager.
- **Klasifikasi toko** (S, A, B, C atau kelas buatan Manager): penyusun variabel, kelas, dan aturan; hasil
  dihitung dari data terbaru dengan penjelasan "Mengapa".
- Halaman **Aktivitas**: catatan BA dan SPV terbaru, diperbarui otomatis.
- **Shift kerja** (Pagi, Middle, Siang) dipilih BA saat membuka hari; tampil di layar BA, dasbor, dan ekspor.
- Dua isian bebas di **Data Traffic** BA: lama stok kosong dan aktivitas kompetitor; tampil di dasbor dan ekspor.
- Jam, hari, dan tanggal di sidebar; tombol kembali ke atas; gulir halus; bilah gulir hijau.
- Tautan "Hubungi administrator sistem" (WhatsApp) di halaman galat, gangguan, pemeliharaan, dan offline.
- `pnpm pilot:update` (SPV Sigit Purnomo, BA Sekti, Manager Dominico Adityo, Superadmin, akun uji) dan
  `pnpm seed:qa` (data contoh QA).
- Perkakas repositori: `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, indeks dokumentasi, CI GitHub,
  Dependabot, templat PR, `pnpm quality`, `pnpm format:check`.

### Diubah

- Huruf: Poppins untuk judul dan kontrol, Quicksand untuk teks, angka tabular Montserrat; Fredoka dihapus.
- Tulisan "Tractivity" berwarna `#17a57f` di tema terang dan gelap.
- Menu aksi baris tidak lagi mengunci gulir halaman, sehingga baris tabel tidak bergeser.
- Pencarian di Pengguna dan Stok realtime ditunda 300 ms sebelum meminta data.
- `.gitignore` disusun ulang; berkas Excel, PDF, tangkapan layar bukti, dan hasil mentah pemindai tidak lagi
  dilacak.

### Migrasi

- `0005_store_scorecard_superadmin`: peran Superadmin, `shifts.work_shift`, dua kolom catatan di
  `traffic_reports`, tabel scorecard dan kelas toko (catatan hanya-tambah). Jalankan `pnpm db:migrate`
  (atau `docker/ops/update.sh` di server).

## [0.4.0] Revisi 3, 9 November 2026 (D105 sampai D124)

Pilot dengan data nyata: nama internal diseragamkan, huruf Fredoka dan Quicksand, satu sistem warna, pemilih
tanggal dan menu pilih baru, tabel 20 baris, kerangka muat, grafik baru, `pilot:init` (pengguna nyata, 73
outlet, 31 SKU, tanpa penjualan), format laporan standar, halaman bantuan, menu perintah (Ctrl K), skrip
pemasang satu perintah untuk server on premise, dan penyesuaian Traefik serta Docker snap (D123, D124).
Laporan: [`docs/REPORT_REVISI_3.md`](docs/REPORT_REVISI_3.md).

## [0.3.0] Revisi 2, 7 November 2026 (D95 sampai D104)

Nama Tractivity dan logo, merek hijau, tema terang bawaan, pencatatan pelanggan pada penjualan, Data Traffic,
kunjungan stok SPV, dan ekspor lengkap untuk Manager. Laporan: [`docs/REPORT_REVISI_2.md`](docs/REPORT_REVISI_2.md).

## [0.2.0] Revisi 1, 29 Oktober 2026 (D68 sampai D94)

Desain claymorphism, dialog dan toast, halaman responsif, 2FA untuk penggunaan nyata, serta putaran uji,
keamanan, dan ketahanan. Laporan: [`docs/REPORT_REVISI_1.md`](docs/REPORT_REVISI_1.md).

## [0.1.0] MVP, 27 Oktober 2026 (Tahap 0 sampai 6)

Aplikasi produktivitas BA: shift, penjualan idempoten, mesin KPI, anomali, rekonsiliasi laporan Guardian,
dasbor Manager dan SPV, PWA offline, log audit hanya-tambah. Laporan: [`docs/REPORT_MVP.md`](docs/REPORT_MVP.md).
