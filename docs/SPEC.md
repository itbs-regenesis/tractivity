# SPEC: Aplikasi Produktivitas BA Uriage (prompt pemilik, versi 2, disimpan apa adanya)

Prompt ini menggantikan seluruh spesifikasi lama (aplikasi sales order dan stok). Spesifikasi lama
masih ada di riwayat git (commit 838fe3d dan sebelumnya). Jika kode, UI, atau dokumen lain
bertentangan dengan file ini, file ini yang menang.

## 0. Cara kerja yang saya minta

- Kerjakan seluruh MVP secara otonom dari awal sampai selesai, tahap demi tahap sesuai bagian 11. Jangan berhenti untuk bertanya. Anda tidak perlu meminta review saya tiap selesai 1 tahap, langsung kerjakan semuanya dulu sampai selesai semua tahapnya, baru saya review diakhir kalau sudah selesai semua. Bila ada hal yang tidak jelas, ambil keputusan paling konservatif dan sederhana, lalu catat di `docs/DECISIONS.md` (keputusan, alasan, cara mengubahnya).
- Setiap akhir tahap: jalankan typecheck, lint, dan tes; perbaiki hingga lulus; tulis ringkasan satu paragraf di `docs/PROGRESS.md`; lanjut ke tahap berikutnya.
- Jangan memakai tanda pisah em dash di teks antarmuka, dokumen, maupun komentar. Pakai koma, titik, atau titik dua.
- Semua teks antarmuka berbahasa Indonesia. Zona waktu tampilan dan batas hari: Asia/Jakarta. Simpan waktu dalam UTC.
- Jangan pernah menaruh rahasia (kata sandi, kunci, token) di repo. Semua lewat `.env`, sediakan `.env.example`.

## 1. Tujuan produk (baca dengan teliti, ini sempat salah arah)

Aplikasi ini BUKAN aplikasi sales order, BUKAN POS, BUKAN manajemen stok. Aplikasi ini hanya untuk **mengukur produktivitas dan kinerja Brand Ambassador (BA) Uriage** yang bertugas di outlet Guardian: seberapa banyak dan seberapa aktif BA menjual, dibandingkan target yang ditetapkan Manager. Fokus ukuran adalah BA, bukan Guardian.

Konsekuensi: jangan membangun fitur order, invoice, harga transaksi, diskon, promo, persetujuan stok, restock, retur, GPS, check-in lokasi, leads, atau hitung approach. Semua itu sengaja dibuang.

## 2. Konteks organisasi

- Pengguna: 2 Manager Uriage, 1 SPV, 10 BA (total sekitar 13 akun).
- Satu BA memiliki satu wilayah. Satu wilayah berisi beberapa outlet Guardian. Satu BA tidak pernah pindah ke wilayah lain. Dalam satu hari, satu BA berada di satu outlet sepanjang jam toko, dan tidak pernah ada dua BA di satu outlet pada hari yang sama.
- BA memakai tablet perusahaan (Android, Chrome, versi tidak diketahui; jangan bergantung pada API browser yang sangat baru).
- Bila BA tidak bekerja, produktivitasnya nol. Itu normal dan tidak perlu penanganan khusus, kecuali opsi proporsional pada target (bagian 6).
- Server: on-premise di kantor, dikelola penuh oleh satu orang IT, tanpa kebijakan IT tertentu. Aplikasi harus bisa diakses dari internet publik lewat domain dan HTTPS (lihat bagian 10).

## 3. Peran dan hak akses (tegakkan di sisi server, bukan hanya UI)

| Fungsi | Manager | SPV | BA |
|---|---|---|---|
| Lihat semua dashboard (semua BA, outlet, wilayah) | ya | ya | tidak |
| Lihat performa diri sendiri | tidak perlu | tidak perlu | ya |
| Buat, ubah, nonaktifkan KPI dan target | ya | tidak | tidak |
| Kelola akun | semua akun | hanya akun BA | tidak |
| Kelola master data (wilayah, outlet, produk) | ya | tidak | tidak |
| Impor laporan Guardian dan rekonsiliasi | ya | lihat hasil saja | tidak |
| Tandai hari tidak bekerja (libur, cuti) | ya | tidak | tidak |
| Koreksi data penjualan atau stok milik BA | ya (dengan alasan, tercatat) | tidak | hanya miliknya pada hari berjalan |
| Input stok awal, stok akhir | tidak | tidak | ya |
| Catat penjualan | tidak | tidak | ya |
| Pengaturan sistem (ambang warna, batas anomali) | ya | tidak | tidak |

SPV tidak boleh mengangkat dirinya atau orang lain menjadi Manager, dan tidak boleh mengubah akun Manager atau SPV. Tulis tes otorisasi untuk matriks ini (setiap sel "tidak" harus menghasilkan 403 di API).

## 4. Alur pengguna BA (tablet, mobile first, sangat sederhana)

1. **Masuk**, lalu halaman **Hari Ini**. BA sudah terhubung ke satu wilayah; BA memilih outlet dari daftar outlet wilayahnya (default ke outlet terakhir).
2. **Mulai hari kerja = input stok awal**: daftar 31 SKU, dikelompokkan per range, dengan stepper jumlah. Nilai awal otomatis diisi dari stok akhir terakhir di outlet itu, BA hanya mengoreksi. Tombol "Sama seperti kemarin" untuk semua SKU. Sebelum stok awal disimpan, BA tidak bisa mencatat penjualan.
3. **Catat penjualan per transaksi saat terjadi**: pilih produk (pencarian dan grid per range), atur qty, tambah beberapa item bila perlu, tombol besar "Simpan transaksi". Satu transaksi = satu pelanggan yang membeli. Cap waktu diambil dari server. Setelah simpan, tampil konfirmasi singkat dan tombol "Batalkan" yang aktif selama 5 menit. Setelah itu koreksi hanya lewat Manager atau lewat void oleh BA di hari yang sama dengan alasan singkat.
4. **Selesai hari kerja = input stok akhir** (daftar yang sama). Setelah disimpan, hari kerja ditutup. Penjualan tidak bisa ditambah lagi (kecuali oleh Manager).
5. **Performa saya**: kartu progres untuk setiap KPI yang berlaku (hari ini, minggu ini, bulan ini): angka aktual, target, persen capaian, warna status, dan skor gabungan. BA hanya melihat data miliknya sendiri. Jangan tampilkan peringkat atau nama BA lain.
6. Daftar riwayat penjualan dan stok miliknya (read only), per hari.

Aturan validasi: qty bilangan bulat 0 sampai batas wajar (default 999 untuk stok, 50 per item penjualan, bisa diubah di pengaturan); satu hari kerja satu BA satu outlet; entri tidak boleh berstempel mundur lebih dari satu hari bagi BA.

**Antrean offline ringan:** karena sinyal di mal bisa buruk, simpan transaksi dan stok yang gagal terkirim di IndexedDB lalu kirim otomatis saat tersambung. Setiap kiriman memakai `client_uuid` (idempoten, tidak boleh dobel). Simpan waktu klien dan waktu server; bila selisih lebih dari 30 menit tandai anomali "sinkron tertunda". Tampilkan indikator sederhana "Menyinkronkan" atau "Semua tersimpan".

## 5. Data dan model (PostgreSQL)

Rancang skema relasional bersih dengan migrasi. Entitas minimum:

- `users` (id, nama, username atau email, password_hash, role: MANAGER|SPV|BA, aktif, totp_secret nullable, dibuat, diubah).
- `regions` (id, nama). `outlets` (id, region_id, nama, kota, jam_buka, jam_tutup nullable, aktif). `ba_regions` (ba_id, region_id) dengan batasan satu BA satu wilayah.
- `products` (id, range, nama, channel, rrp_idr nullable hanya sebagai referensi, barcode_ean nullable, serial_unik boolean default false, aktif). Seed dari `uriage_products_seed.csv` (31 SKU).
- `shifts` (id, ba_id, outlet_id, tanggal lokal, dibuka_pada, ditutup_pada, status). Unik pada (ba_id, tanggal) dan unik pada (outlet_id, tanggal).
- `stock_counts` (shift_id, tipe: BUKA|TUTUP, product_id, qty).
- `sales` (id, client_uuid unik, shift_id, ba_id, outlet_id, waktu_server, waktu_klien, void_pada nullable, void_alasan, void_oleh). `sale_items` (sale_id, product_id, qty, serial nullable).
- `kpi_definitions`, `targets` (bagian 6), `non_working_days` (ba_id, tanggal, alasan, oleh).
- `guardian_reports`, `guardian_report_rows`, `reconciliation_results` (bagian 8).
- `anomaly_flags` (jenis, ba_id, outlet_id, tanggal, detail, status: BARU|DILIHAT|ABAIKAN, dilihat_oleh).
- `audit_log` (siapa, kapan, aksi, entitas, nilai_lama, nilai_baru, alasan). Semua ubah, void, hapus, ubah KPI atau target, ubah akun, impor, dan login gagal wajib tercatat. Tidak ada operasi hapus fisik pada data penjualan dan stok; hanya void.
- Kolom `serial` pada `sale_items` dan `barcode_ean` pada `products` ada tetapi **belum dipakai**. Buat antarmuka internal `SaleVerifier` dengan satu implementasi agregat sekarang; jangan membangun UI scan barcode. Kita menambahkan scan nanti bila nomor seri unik terkonfirmasi.

## 6. Mesin KPI dan target (fleksibel tetapi terbatas)

Manager membuat KPI dan target sendiri di dasbor; tidak ada formula bebas. Setiap KPI dibangun dari komponen tetap:

- **Metrik** (daftar tetap): `unit_terjual` (total), `unit_terjual_per_sku` (dengan filter produk atau range), `jumlah_transaksi`, `unit_per_transaksi`, `hari_aktif` (jumlah hari kerja yang dibuka dengan stok awal).
- **Periode**: harian, mingguan (Senin sampai Minggu), bulanan, atau rentang tanggal bebas.
- **Cakupan target**: per BA, per outlet, atau per kombinasi BA dan outlet, atau semua BA. Bila ada lebih dari satu target yang berlaku, yang paling spesifik menang (BA dan outlet, lalu BA, lalu outlet, lalu semua).
- **Target**: angka, tanggal berlaku (mulai, selesai), bobot (default 1), batas atas persen untuk skor gabungan (default 100 persen; tampilan tetap menunjukkan persen sebenarnya), opsi proporsional hari tidak bekerja (default mati).
- **Capaian** = aktual / target. **Skor gabungan BA** untuk suatu periode = jumlah (bobot x min(capaian, batas atas)) / jumlah bobot semua KPI yang berlaku.
- **Warna status** dengan ambang yang bisa diubah Manager di pengaturan (default merah di bawah 70 persen, kuning 70 sampai di bawah 100 persen, hijau 100 persen ke atas).
- **Riwayat versi**: mengubah KPI atau target tidak boleh mengubah hasil periode yang sudah lewat. Implementasikan dengan `valid_from` dan `valid_to`: perubahan menutup versi lama dan membuat versi baru yang berlaku mulai tanggal yang dipilih (default hari ini). Koreksi surut hanya lewat opsi eksplisit dan tercatat di audit.
- Manager dapat menyalin target ke banyak BA atau outlet sekaligus (aksi massal), dan menonaktifkan KPI.
- Hitung capaian di sisi server dengan fungsi murni yang mudah diuji. Tulis tes unit untuk setiap metrik, resolusi prioritas cakupan, skor gabungan, versi, dan opsi proporsional.

## 7. Dasbor (Manager dan SPV; live)

Pembaruan live: pakai Server-Sent Events atau polling 15 detik (pilih yang lebih sederhana dan stabil; cukup untuk puluhan pengguna). Filter global di atas: periode (hari ini, 7 hari, bulan ini, bulan lalu, rentang bebas), wilayah, outlet, BA. Tampilan minimalis, kartu ringkasan di atas lalu grafik.

Analisis wajib:
1. Peringkat BA berdasarkan unit terjual.
2. Peringkat outlet berdasarkan unit terjual.
3. Produk terlaris (total).
4. Produk terlaris per outlet (pilih outlet, tampilkan 10 teratas).
5. Rata-rata penjualan per hari per bulan (unit per hari kerja aktif, tiap bulan, dengan filter BA atau outlet).
6. Garis tren penjualan menurut kuantitas (harian, mingguan, bulanan).

Tambahan (sederhana, tetap minimalis):
- Capaian vs target per BA (tabel dengan warna status, skor gabungan).
- Peringkat wilayah.
- Panel "Hari ini live": BA yang sudah membuka hari kerja, total unit hari ini, umpan transaksi terbaru.
- Panel "Perlu dilihat": daftar anomali (bagian 9) dan status rekonsiliasi.
- Ekspor CSV dan Excel untuk tabel peringkat dan log penjualan (Manager dan SPV).
- Tampilkan label "Sementara (belum diverifikasi)" untuk bulan yang laporan Guardian-nya belum diimpor, dan "Final" setelah rekonsiliasi.

Gunakan pustaka grafik ringan (mis. Recharts atau ECharts), format angka dan tanggal Indonesia, skeleton saat memuat, dan tabel yang bisa diurutkan.

## 8. Verifikasi bulanan dengan laporan Guardian

Laporan Guardian hanya bulanan dan formatnya belum kita ketahui (kemungkinan Excel atau CSV, tingkat detail per outlet dan SKU). Karena itu bangun pengimpor yang fleksibel:

- Manager mengunggah file CSV atau XLSX, memilih bulan, lalu **memetakan kolom** lewat antarmuka (kolom outlet, kolom produk, kolom qty, kolom tanggal bila ada). Pemetaan bisa disimpan sebagai templat.
- **Pencocokan nama** outlet dan produk ke master data memakai kemiripan teks, dengan layar konfirmasi untuk yang tidak pasti. Simpan alias yang dikonfirmasi agar bulan depan otomatis.
- Rekonsiliasi per outlet x SKU x bulan: `klaim` = jumlah qty penjualan BA (non-void) di bulan itu; `guardian` = qty dari laporan. Terverifikasi = min(klaim, guardian). Status: SESUAI (klaim kurang atau sama dengan guardian), MELEBIHI (klaim di atas guardian, tampilkan selisih), TIDAK_ADA_DI_LAPORAN.
- Karena satu outlet pada praktiknya dilayani satu BA, hasil per outlet dikaitkan ke BA yang bertugas. Tampilkan juga rasio terverifikasi per BA dan per bulan.
- Ingat batasan: penjualan Guardian termasuk pembelian tanpa peran BA, jadi rekonsiliasi hanya membatasi klaim, bukan membuktikannya. Tulis catatan ini di layar rekonsiliasi.
- Jangan membuat keputusan otomatis (tanpa hukuman atau pemotongan). Hasilnya hanya ditampilkan.
- Sediakan file contoh `docs/contoh_laporan_guardian.csv` yang dibuat sendiri dari data dummy untuk menguji pengimpor.

## 9. Bendera anomali (hanya untuk dilihat, tanpa hukuman)

Hitung otomatis (job harian dan saat input), tampilkan di "Perlu dilihat", dan Manager atau SPV dapat menandai DILIHAT atau ABAIKAN:
- Stok akhir SKU lebih besar dari stok awal: "kemungkinan ada tambahan stok". Tidak ada input restock; untuk SKU itu jangan dipakai dalam pemeriksaan stok.
- Total qty klaim SKU melebihi (stok awal dikurangi stok akhir) pada SKU tanpa dugaan tambahan stok: "klaim melebihi selisih stok". Beri label bahwa ini bisa wajar bila ada restock.
- Banyak transaksi dalam jeda sangat singkat (default 5 transaksi dalam 60 detik).
- Transaksi di luar jam buka outlet (jika jam diisi) atau di luar jam wajar (default sebelum 08.00 atau sesudah 22.00).
- Waktu klien dan waktu server berbeda lebih dari 30 menit.
- Outlier statistik: BA yang unit per hari kerjanya lebih dari 2,5 simpangan baku di atas rata-rata BA lain dalam bulan yang sama.
- Hari kerja dibuka tetapi tidak ditutup sampai akhir hari berikutnya.
- Ambang bisa diubah Manager di pengaturan. Tulis tes untuk setiap aturan.

## 10. Keamanan, deployment, dan operasional

- **Auth:** login username atau email dan kata sandi (argon2id atau bcrypt), sesi cookie httpOnly secure sameSite, batas percobaan login dan penguncian sementara, kebijakan kata sandi minimal 10 karakter, ganti kata sandi pertama kali, reset oleh Manager atau SPV (SPV hanya untuk BA). **TOTP 2FA** untuk Manager dan SPV (wajib diaktifkan setelah login pertama; sediakan kode pemulihan). BA tanpa 2FA.
- Header keamanan (CSP, HSTS, X-Content-Type-Options, frame-ancestors), perlindungan CSRF, validasi input dengan skema (mis. zod) di semua endpoint, query berparameter, batas ukuran unggahan dan tipe file untuk impor, pembatasan laju untuk endpoint sensitif.
- **Deployment:** `docker compose` berisi aplikasi, PostgreSQL, dan profil opsional `cloudflared`. Sediakan `docs/DEPLOY.md` berbahasa Indonesia langkah demi langkah untuk Ubuntu Server: instal Docker, isi `.env`, jalankan migrasi, buat akun Manager pertama lewat variabel lingkungan atau perintah CLI.
- **Akses publik dengan HTTPS (panduan utama): Cloudflare Tunnel.** Jelaskan langkah beli domain, pindah nameserver ke Cloudflare, buat tunnel, arahkan hostname ke layanan aplikasi, tanpa membuka port router. Tulis juga alternatif Caddy dengan Let's Encrypt (bila ada IP publik tetap dan port 80 dan 443 terbuka). Jelaskan cara memeriksa apakah ISP memakai CGNAT.
- **Backup:** skrip `pg_dump` harian dengan retensi 14 hari ke folder terpisah, skrip restore, dan catatan uji restore. Healthcheck dan log terstruktur. Skrip pembaruan aplikasi yang aman (backup sebelum migrasi).
- **PWA:** manifest, ikon, mode standalone, service worker untuk cache aset dan antrean offline (bagian 4). Aplikasi harus bisa dipasang di Chrome Android.
- Kinerja: halaman BA harus terasa instan (kurang dari 1 detik setelah muat awal pada tablet menengah); kueri dasbor memakai indeks dan agregasi di sisi database.

## 11. Tahapan kerja (urutan wajib)

**Tahap 0, audit repo yang sudah ada.** Repo saat ini adalah hasil prompt versi lama (aplikasi sales order dan stok). Periksa seluruh struktur, tumpukan teknologi, skema, dan fitur. Tulis `docs/AUDIT_REPO.md`: apa yang bisa dipakai ulang (auth, kerangka PWA, komponen UI, konfigurasi), apa yang dibuang (order, harga transaksi, promo, diskon, approval, GPS, manajemen stok, leads). Pertahankan tumpukan yang ada bila sudah sehat dan sesuai kebutuhan (web app full-stack dengan PostgreSQL); bila tidak ada atau tidak cocok, gunakan TypeScript dengan Next.js, PostgreSQL, ORM bertipe (Drizzle atau Prisma), dan Docker Compose, lalu catat alasannya. Hapus kode dan tabel yang tidak dipakai, jangan hanya disembunyikan. Rapikan riwayat migrasi.

**Tahap 1, fondasi:** skema dan migrasi, seed 31 SKU dari CSV, auth dan peran, matriks otorisasi dengan tes, audit log, pengelolaan master data (wilayah, outlet, pengguna) termasuk impor CSV untuk BA, wilayah, dan outlet (data asli akan datang menyusul), pengaturan sistem.

**Tahap 2, sisi BA:** halaman Hari Ini, stok awal dan akhir, pencatatan transaksi per kejadian, void dan koreksi, riwayat, antrean offline, PWA. Uji alur penuh BA dengan tes end-to-end.

**Tahap 3, KPI dan target:** CRUD KPI dan target oleh Manager dengan versi, aksi massal, hari tidak bekerja, mesin capaian dan skor, tes unit lengkap, tampilan progres di sisi BA.

**Tahap 4, dasbor:** semua analisis bagian 7, filter, live, ekspor, label sementara atau final.

**Tahap 5, verifikasi dan anomali:** pengimpor laporan Guardian dengan pemetaan kolom, rekonsiliasi, bendera anomali dan panel "Perlu dilihat".

**Tahap 6, data dummy, deployment, dan penutup:**
- Skrip `seed:dummy` membuat 10 BA, 1 SPV, 2 Manager, 10 wilayah dengan 2 sampai 3 outlet generik (tanpa nama outlet nyata), dan riwayat 90 hari yang realistis (pola akhir pekan lebih ramai, variasi antar BA, beberapa hari libur, beberapa anomali yang sengaja ditanam). Semua data dummy bertanda `is_dummy` dan bisa dihapus dengan satu perintah `purge:dummy` tanpa menyentuh data asli. Kata sandi dummy hanya untuk lingkungan pengembangan dan harus diganti di produksi.
- `docs/DEPLOY.md`, `docs/PANDUAN_PENGGUNA.md` (satu halaman untuk BA, satu untuk Manager dan SPV), `docs/DECISIONS.md`, `docs/REPORT_MVP.md`.
- Jalankan seluruh tes, build produksi, dan uji alur penuh pada build itu.

## 12. UI dan UX

Intuitif, minimalis, modern, mulus. Pakai satu bahasa desain konsisten: ruang putih lega, tipografi sans-serif bersih (mis. Inter), satu warna aksen, sudut membulat lembut, kartu bersih. Halaman BA: sentuhan besar (target minimal 48 px), satu tindakan utama per layar, tombol utama menetap di bawah, tanpa menu bertingkat. Transisi halus (sekitar 150 sampai 250 ms), umpan balik sentuhan, keadaan memuat dan kosong yang rapi, pesan kesalahan jelas dan sopan. Dasbor: padat tetapi tidak ramai, hierarki jelas, filter selalu terlihat, responsif dari tablet sampai desktop. Dukung orientasi potret dan lanskap tablet. Aksesibilitas dasar (kontras, label, fokus keyboard). Tidak ada animasi berlebihan.

## 13. Yang sengaja BELUM dibangun (jangan dibangun, cukup sediakan titik sambung)

- Scan barcode dan verifikasi nomor seri per unit (menunggu konfirmasi nomor seri unik; kolom `serial` dan antarmuka `SaleVerifier` sudah disiapkan).
- Leads, approach, konversi dari approach.
- Restock, retur, order, harga transaksi, promo, diskon, approval, lokasi atau GPS.
- Notifikasi push atau WhatsApp.
Tulis di `docs/REPORT_MVP.md` bagian "Langkah berikutnya" bagaimana masing-masing akan ditambahkan nanti.

## 14. Kriteria selesai MVP

- Semua tahap 0 sampai 6 selesai dengan typecheck, lint, tes unit, tes otorisasi, dan tes end-to-end utama lulus.
- BA dapat: masuk, membuka hari dengan stok awal, mencatat beberapa transaksi, menutup hari dengan stok akhir, dan melihat capaiannya.
- Manager dapat: membuat KPI dan target untuk BA dan outlet, melihat semua dasbor live, mengelola akun, mengimpor laporan contoh dan melihat rekonsiliasi, dan menandai hari tidak bekerja.
- SPV dapat melihat dasbor dan mengelola akun BA, tetapi tidak dapat membuat KPI, target, atau mengubah akun Manager.
- Build produksi berjalan lewat Docker Compose; `docs/DEPLOY.md` cukup jelas untuk diikuti orang lain.
- `docs/REPORT_MVP.md` berisi: fitur yang selesai, keputusan dan asumsi, batasan yang diketahui, hal yang belum diuji, dan daftar tindakan manual untuk saya (beli domain, atur Cloudflare Tunnel, ganti kata sandi, isi data asli, konfirmasi nomor seri, kirim contoh laporan Guardian).

---

## Lampiran A. Tambahan Revisi 4 (permintaan pemilik, ringkasan butir demi butir)

Disampaikan setelah Manager bertemu pemilik aplikasi, sebelum pilot. Keputusan atas tiap butir ada di
`docs/DECISIONS.md` (D125 sampai D136).

1. **SPV.** Halaman sendiri untuk memantau stok tiap store secara real time per SKU (supaya SPV dan Manager dapat
   memutuskan memindahkan stok dari store yang berlebih dan lambat ke store yang habis). Scorecard tiap store Guardian
   yang dinilai SPV dengan formulir: Planogram sesuai? / Header sudah ada logo URIAGE? / Hero product eye level (Cica Daily
   dan Thermal Water)? / Price tag benar? / Tester tersedia? / Stok lengkap untuk semua SKU? (semua Ya atau Tidak); foto
   planogram shelf (satu gambar, maksimal 10 MB); catatan planogram; ada promosi URIAGE di lokasi store (end gondola,
   standee, CSS, videotron, dll)? (Ya atau Tidak); foto promosi (maksimal 5 berkas, 10 MB per berkas); catatan promosi
   yang berjalan; estimasi traffic area Derma di weekday (Senin sampai Jumat) dan weekend (Sabtu dan Minggu) menurut store
   manager; data sales bulanan kompetitor menurut store manager (rentang `<10 jt`, `15-25 jt`, `25-40 jt`, `>40 jt`)
   untuk LRP, BIODERMA, CETHAPIL, LABORE, ERHA. Semua masukan SPV dan BA dapat dipantau penuh secara real time dan
   dapat ditampilkan catatannya; hasil BA terlihat SPV (termasuk masukan SPV sendiri); Manager melihat semuanya.
2. **Klasifikasi store S, A, B, C menurut traffic.** Buat penyusunnya dulu; Manager menentukan sendiri variabel
   pengukuran, parameter scorecard, dan aturan klasifikasi di dasbor Manager (contoh: kelas SS harus di Mall Ciputra,
   traffic di atas 250 per hari, penjualan 100 juta per hari). Sediakan alat, penerapan logika, dan basis datanya.
3. **Superadmin.** Semua akses dan fitur Manager ditambah yang lebih kuat: reset dan ganti kata sandi pengguna, kelola
   log dan aktivitas, kelola basis data, dan usulan lain.
4. **Koreksi GSM.** Huruf Poppins (boleh dipadukan dengan Montserrat atau Quicksand); teks logo "Tractivity" `#17a57f`
   di tema terang dan gelap; gulir halus; tombol gulir hijau; komponen jam, tanggal, dan hari di kanan nama pengguna
   di sidebar.
5. **Sentuhan akhir UI/UX** (warna, huruf, teks, bentuk, grid, perataan, animasi, transisi, hover, bayangan) memakai
   bahan di folder `skill/`; perbaiki baris tabel yang bergeser saat tombol titik tiga di halaman Pengguna ditekan;
   tampilan khusus bila server mati atau galat dengan tautan "hubungi administrator sistem" ke `wa.me/6285708429518`;
   tema pertama kali harus terang.
6. **Sentuhan akhir sistem, fungsi, dan keamanan.** Audit dulu; skenario galat dan hambatan (pembatas laju, debounce, dll
   bila perlu); pastikan tidak ada SQL injection dan sejenisnya.
7. **Data.** Tambah BA "Sekti" (wilayah diisi manual nanti); ubah nama SPV menjadi "Sigit Purnomo"; tambah tiga akun
   admin (BA Admin, SPV Admin, Manager Admin) untuk pengujian; tambah Manager "Dominico Adityo"; buat 5 atau 6 data contoh
   untuk pencatatan dan stok bagi pilot dan QA (dihapus total saat naik ke Production).
8. **Tampilan BA.** Di Data Traffic tambah dua isian bebas: "Sudah berapa lama stock kosong (jika ada)" dan "Aktivitas
   Kompetitor (LRP, Bioderma, Cethapil, dll) - Promo, GWP, dll"; laporan dan data disesuaikan. BA memilih shift sebelum
   mulai bekerja: Pagi (08.00 - 17.00), Middle (11.00 - 20.00), Siang (14.00 - 22.00); basis data dan tampilan terkait
   disesuaikan.
9. **Repositori.** Rapikan kode dan berkas untuk didorong ke GitHub divisi; `.gitignore` agar hanya berkas penting yang
   masuk (tanpa berkas berat, rahasia, Excel, PDF); dokumentasi profesional, formal, dan tertata; lint dan format rapi;
   tambahkan perkakas kualitas (lint, format, audit keamanan, dll); pastikan semuanya benar dengan Playwright.
