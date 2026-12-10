# Keputusan dan asumsi

Setiap entri: keputusan, alasan, cara mengubahnya. Nomor tidak dipakai ulang. Spesifikasi ada di
`docs/SPEC.md`; bila entri ini bertentangan dengan spesifikasi, entri ini hanya berlaku di bagian
yang spesifikasinya diam atau ambigu.

## Tumpukan dan struktur

**D1. Tumpukan lama dipertahankan.** Next.js 16, PostgreSQL 18, Drizzle, Zod, Tailwind, Serwist.
Alasan: sehat, sudah teruji, cocok dengan kebutuhan (web app penuh dengan PostgreSQL). Mengganti
hanya menambah risiko. Ubah: tidak perlu.

**D2. Satu set migrasi baru menggantikan tujuh migrasi lama.** Alasan: belum ada data produksi dan
skema berubah total; riwayat lama hanya membingungkan. Cara: `drizzle/` dibuat ulang dari skema
baru ditambah SQL tulisan tangan untuk batasan, pemicu dan hak akses.

**D3. Nama kolom dan kode dalam bahasa Inggris, teks antarmuka dalam bahasa Indonesia.** Nilai
enumerasi yang disebut spesifikasi dipakai persis: `MANAGER|SPV|BA`, `BUKA|TUTUP`,
`BARU|DILIHAT|ABAIKAN`, `SESUAI|MELEBIHI|TIDAK_ADA_DI_LAPORAN`. Alasan: aturan CLAUDE.md
(kode dan komentar Inggris) dan konsistensi dengan kode yang ada.

**D4. Awalan URL: `/ba` untuk BA, `/dasbor` untuk Manager dan SPV.** Satu antarmuka manajemen,
tombol aksi tertentu hanya tampil untuk Manager, dan server menegakkan haknya sendiri.

**D5. Grafik memakai Recharts, dimuat malas hanya di dasbor.** Halaman BA tidak memuatnya.
Alasan: spesifikasi meminta pustaka grafik ringan. Ubah: ganti komponen di `src/components/charts`.

**D6. `light-dark()` diganti `prefers-color-scheme` biasa.** Alasan: tablet BA memakai Chrome
dengan versi tidak diketahui; `light-dark()` baru ada di Chrome 123. Tailwind 4 sudah menuntut
Chrome 111, jadi itu batas bawah yang diterima. Ubah: `src/styles/tokens.css`.

## Domain

**D10. Tidak ada kolom `code` pada outlet; nama outlet unik (tanpa membedakan huruf besar).**
Alasan: spesifikasi tidak memintanya, dan nama dipakai pencocokan laporan Guardian. Ubah: tambah
kolom lewat migrasi baru.

**D11. Tanggal hari kerja (`business_date`) ditentukan dari waktu kejadian, bukan waktu server.**
Waktu kejadian = waktu klien bila berada dalam `[sekarang - 24 jam, sekarang + 10 menit]`, jika
tidak waktu server. Alasan: transaksi offline yang tersinkron keesokan harinya harus tetap masuk
hari kerjanya (spesifikasi: tidak boleh mundur lebih dari satu hari). `waktu_server` tetap dicatat
dan tetap menjadi cap waktu resmi; selisih lebih dari 30 menit memunculkan anomali "sinkron
tertunda". Kolom `occurred_at` menyimpan waktu kejadian yang dipakai.

**D12. Penjualan masuk ke hari kerja (shift) dengan `business_date` yang sama dengan waktu
kejadian dan statusnya masih `OPEN`.** Setelah hari kerja ditutup, hanya Manager yang boleh
menambah atau mengoreksi penjualan.

**D13. Koreksi penjualan oleh Manager = void penjualan lama ditambah penjualan pengganti dalam
satu transaksi basis data (`corrected_from`).** Alasan: `sale_items` tidak pernah diubah atau
dihapus ("hanya void"); riwayat tetap utuh. Koreksi stok: nilai lama dan baru masuk audit log
beserta alasan.

**D14. Batal oleh BA dalam 5 menit tidak butuh alasan; void BA setelahnya (hari yang sama)
wajib beralasan.** Batas 5 menit dan batas hari ada di pengaturan (`cancel_window_minutes`).
BA boleh void hari yang sama bahkan setelah hari kerja ditutup (sesuai kata spesifikasi "di hari
yang sama"); anomali stok akan menangkap ketidakcocokannya.

**D15. KPI dan target sama-sama berversi lewat `valid_from`/`valid_to` (setengah terbuka:
`valid_to` tidak ikut) dan kunci seri `series_id`.** Versi yang berlaku untuk suatu periode
dipilih pada **tanggal acuan = min(akhir periode, hari ini)**. Akibatnya perubahan yang berlaku
mulai tanggal X tidak mengubah periode yang seluruhnya berakhir sebelum X, sedangkan periode
berjalan memakai versi terbaru. Menonaktifkan KPI menutup versi dan targetnya (`valid_to` = tanggal
berlaku penonaktifan). Koreksi surut (tanggal berlaku di masa lalu) hanya dengan opsi eksplisit dan
alasan, dan tidak boleh lebih awal dari awal versi yang sedang berjalan. Mengaktifkan kembali = membuat KPI baru.

**D16. Resolusi cakupan target untuk satu BA: tingkat paling spesifik yang punya target menang
sebagai satu kesatuan.** Urutan: BA+outlet, BA, outlet, semua. Untuk tingkat BA+outlet dan outlet
bisa ada beberapa target (satu per outlet); tiap target menjadi satu butir penilaian dengan bobot
sendiri, dan aktualnya hanya penjualan BA itu di outlet tersebut (target outlet dinilai atas
kontribusi BA, bukan seluruh penjualan outlet).

**D17. Periode `RANGE` memakai `range_start`/`range_end` pada target.** Kartu BA menampilkannya
selama hari ini berada di dalam rentang.

**D18. Opsi proporsional memotong target sebesar hari tidak bekerja BA itu dalam periode
(`target x (hari periode - hari libur) / hari periode`).** Tidak berlaku untuk metrik rasio
(`unit_per_transaksi`). Bila seluruh hari periode libur, butir itu tidak dinilai.

**D19. Nilai target `numeric(12,2)`; aktual dan capaian dihitung dengan angka JS biasa.** Ini
bukan uang, jadi aturan "tanpa float" CLAUDE.md untuk rupiah tidak berlaku. Capaian ditampilkan
dalam persen bulat; skor gabungan satu desimal.

**D20. Skor gabungan dihitung per kelompok periode (harian, mingguan, bulanan, rentang).**
Spesifikasi menyebut skor "untuk suatu periode"; mencampur KPI harian dan bulanan tidak bermakna.

**D21. Rekonsiliasi dihitung per outlet x SKU x BA x bulan.** Qty laporan Guardian per outlet x
SKU dibagi ke BA yang mengklaim di outlet itu secara proporsional (sisa terbesar, dibatasi
klaim). Kasus normal (satu BA per outlet per bulan) sama dengan `min(klaim, guardian)`.

**D22. Status rekonsiliasi: `TIDAK_ADA_DI_LAPORAN` bila outlet x SKU tidak punya baris sama sekali
di laporan; `MELEBIHI` bila klaim di atas qty laporan; selain itu `SESUAI`.** Bulan "Final" bila
ada laporan berstatus `FINAL` untuk bulan itu, selain itu "Sementara".

**D23. Pencocokan nama: persis (setelah normalisasi) atau alias tersimpan = otomatis; skor
kemiripan >= 0,90 = otomatis; 0,55 sampai 0,90 = perlu konfirmasi dengan tiga saran; di bawahnya
= belum cocok.** Baris yang tetap tidak cocok saat finalisasi diabaikan dan dihitung di ringkasan.

**D24. Anomali dihitung saat input (penjualan, tutup hari) dan oleh pekerjaan berkala setiap 15
menit di dalam proses server; juga bisa dijalankan manual (`pnpm anomalies:run`).** Kunci
deduplikasi mencegah bendera ganda dan status DILIHAT/ABAIKAN tidak tertimpa.

**D25. "Sinkron tertunda" = `waktu_server - waktu_klien > 30 menit`; "di luar jam" memakai waktu
kejadian dan jam buka/tutup outlet bila diisi, selain itu 08.00 sampai 22.00.**

## Keamanan

**D30. Login boleh dengan username atau email.** Username huruf kecil `a-z0-9._-`, email opsional
dan unik.

**D31. TOTP: rahasia disimpan terenkripsi AES-256-GCM dengan `APP_SECRET`; 8 kode pemulihan sekali
pakai disimpan ter-hash (SHA-256).** Manager dan SPV yang belum mengaktifkan TOTP diarahkan ke
`/aktifkan-2fa` setelah ganti sandi dan tidak bisa memakai fitur lain sebelum selesai. Kode salah
dihitung sebagai percobaan login gagal (penguncian yang sama). Reset 2FA seorang Manager dilakukan
Manager lain (SPV hanya untuk BA, tetapi BA tanpa 2FA). Bila satu-satunya Manager kehilangan
perangkat dan kode pemulihan: perintah CLI `pnpm user:reset-2fa` di server (ada di DEPLOY.md).

**D32. `APP_SECRET` wajib di produksi; di pengembangan ada nilai contoh di `.env.example`.**

**D33. Unggahan laporan Guardian: maksimal 5 MB, hanya `.csv` dan `.xlsx` (tanda tangan berkas
diperiksa), dibaca di memori, tidak disimpan sebagai berkas.** Isi sel disimpan sebagai JSON di
tabel laporan sampai difinalisasi.

**D34. `Permissions-Policy` menolak kamera, mikrofon dan lokasi.** Pemindai barcode tidak
dibangun.

## Operasional

**D40. Pembaruan dasbor memakai polling 15 detik, bukan SSE.** Alasan: lebih sederhana dan stabil
di belakang Cloudflare Tunnel dan proksi; cukup untuk puluhan pengguna. Polling berhenti saat tab
tidak terlihat.

**D41. Antrean offline memakai IndexedDB lewat pembungkus kecil sendiri (tanpa Dexie).** Antrean
berurutan (buka hari, penjualan, tutup hari), tiap item punya `client_uuid`. Kegagalan permanen
(4xx) ditandai dan ditampilkan ke BA; kegagalan sementara dicoba lagi. Batal atas penjualan yang
masih di antrean cukup menghapusnya dari antrean.

**D42. Data dummy memakai kolom `is_dummy` pada tabel induk; `purge:dummy` menghapus semuanya dengan
peran migrator (pemicu "tanpa hapus" dilewati lewat pengaturan sesi khusus yang hanya bisa dipakai
peran itu).** Data asli tidak disentuh karena penghapusan selalu lewat `is_dummy = true`.

**D43. Akun Manager pertama dibuat lewat perintah CLI (`pnpm manager:create`) atau variabel
`INITIAL_MANAGER_USERNAME`/`INITIAL_MANAGER_PASSWORD` yang dibaca skrip bootstrap saat
`docker compose up`; sandinya wajib diganti saat login pertama.**

**D44. Cloudflare Tunnel dipasang sebagai profil Compose `tunnel`, Caddy sebagai profil `caddy`.**
Aplikasi hanya terpasang ke jaringan Docker internal dan `127.0.0.1`.

## Tambahan saat pembangunan

**D50. Next.js dinaikkan ke 16.4.2 dan Zod ke 4.6.6 (patch), Zod disatukan lewat `overrides`.**
Alasan: `pnpm audit --prod` menemukan advisory pada Next.js 16.0.0 sampai 16.4.0 (dua kritis, satu
tinggi) dan Zod di bawah 4.6.6. Keduanya rilis patch dalam batas usia rilis pnpm. Sisa temuan:
`uuid` (sedang) lewat `exceljs`; celahnya ada di uuid v3/v5/v6 dengan buffer dari pemanggil,
sedangkan exceljs hanya memakai v4, jadi diterima dan dicatat. Ubah: naikkan `exceljs` bila
rilis baru membawa uuid terbaru.

**D51. Stok akhir dimulai kosong, tidak diisi dari penjualan.** Alasan: hitungan akhir yang sudah
berisi "stok awal dikurangi klaim" selalu cocok dengan klaim, sehingga pemeriksaan anomali
"klaim melebihi selisih stok" tidak pernah bisa menangkap apa pun. Tombol "Isi sisanya 0" ada
agar tidak melelahkan. Stok awal justru diisi dari stok akhir terakhir (sesuai spesifikasi).

**D52. Antrean offline dimiliki satu pengguna.** Tiap item membawa `userId`; satu tablet yang
dipakai dua BA tidak pernah mengirim data BA lain sebagai miliknya. Cache `today` juga per pengguna.

**D53. Dari layar Riwayat, void oleh BA selalu meminta alasan.** Pembatalan tanpa alasan hanya
lewat tombol "Batalkan" tepat setelah menyimpan (jendela 5 menit). Server tetap memutuskan:
sebelum batas tanpa alasan, sesudahnya wajib.

**D54. Kode TOTP tidak bisa dipakai dua kali.** Langkah 30 detik terakhir yang diterima disimpan
(`users.totp_last_step`); kode dengan langkah yang sama atau lebih lama ditolak. Toleransi satu
langkah ke kiri dan kanan untuk selisih jam.

**D55. Penjelasan D42:** pemicu penghapusan dilewati lewat `set_config('app.allow_purge', 'on', true)`
dalam transaksi. Setelan itu bisa dibuat siapa saja, tetapi hanya peran pemilik skema (migrator)
yang punya hak DELETE pada tabel itu, sehingga peran aplikasi tidak bisa memanfaatkannya.

**D56. Pemeriksaan jam "di luar jam" memakai menit dalam hari di Asia/Jakarta dari waktu
kejadian, batas dihitung termasuk.** 08:00 dan 22:00 tepat masih dianggap di dalam jam.

**D57. Daftar penjualan Manager menampilkan satu baris per transaksi; ekspor log penjualan satu
baris per item** (lebih mudah dianalisis di Excel).

**D58. KPI periode rentang tanggal berlaku untuk tanggal mana pun secara bawaan; target rentang
yang sudah dimulai berlaku sejak awal rentangnya.** Alasan: kampanye sering ditetapkan setelah
mulai, dan tanpa ini versi KPI atau target (yang berlaku sejak hari pembuatan) tidak ikut dalam
penilaian rentang itu. Ubah: isi tanggal berlaku secara eksplisit saat membuat.

## Tahap akhir: uji ujung ke ujung, kemasan, pemasangan

**D60. Uji ujung ke ujung memakai basis data sendiri (`uriage_e2e`) di PostgreSQL pengembangan,
dibangun ulang dari migrasi setiap kali dijalankan.** Alasan: data contoh pengembangan tidak boleh
tersentuh, dan tiap proses mulai dari keadaan yang sama. Sesi untuk uji dibuat langsung di basis
data (kode TOTP hanya boleh dipakai sekali per akun, jadi sepuluh uji paralel yang masuk lewat
formulir akan saling menabrak); alur masuk, 2FA dan ganti kata sandi diuji lewat formulir asli
dengan akun sendiri-sendiri. Tiap proyek Playwright (ponsel, desktop) punya akun, wilayah dan outlet
sendiri. Ubah: `tests/e2e/env.ts` (alamat basis data) dan `global-setup.ts`.

**D61. Gambar Docker: `runner` (aplikasi, 420 MB) dan `tools` (kode lengkap untuk migrasi dan
perintah satu kali, 1,4 GB).** Migrasi berjalan sebagai layanan sekali jalan sebelum aplikasi naik,
memakai peran `uriage_migrator`; aplikasi hanya memegang `uriage_app`. Pintu masuk dipilih dengan
profil Compose (`tunnel` atau `caddy`) lewat `COMPOSE_PROFILES` di `.env`. Gambar dibangun di server,
bukan diunduh dari registri: tidak ada layanan pihak ketiga yang perlu dipercaya. Ubah:
`Dockerfile`, `docker/compose.yml`.

**D62. Pemulihan cadangan memulihkan data dulu, baru menerapkan hak akses skema, ke basis data baru
yang kemudian ditukar namanya.** Ditemukan saat menguji skrip: bila `schema-bootstrap.psql` (yang
memberi peran aplikasi hak penuh atas tabel yang dibuat sesudahnya) dijalankan sebelum `pg_restore`,
hasil pemulihan memberi aplikasi hak UPDATE dan DELETE atas `audit_log` dan `sale_items`, karena
berkas cadangan hanya menambah hak, tidak pernah mencabutnya. Urutan yang benar ditegakkan skrip,
yang juga memeriksa hasilnya dan berhenti bila hak itu terbuka. Basis data lama tidak dihapus
melainkan diganti nama (`uriage_before_restore_...`), sehingga pemulihan yang gagal atau salah
berkas bisa dibatalkan. Ubah: `docker/ops/restore.sh`, `restore-test.sh`.

**D63. Aturan tata letak yang mencegah halaman melebar dari layar.** Uji tata letak pada lebar 320,
768, 1024 dan 1366 menemukan tiga penyebab: `fieldset` melebar sebesar isinya, item grid tidak mau
menyusut di bawah isinya, dan `ScrollRegion` tidak benar-benar bisa digulir. Perbaikannya ada di
`globals.css` (`fieldset { min-width: 0 }`, `.grid > * { min-width: 0 }`) dan `scroll-region.tsx`
(`overflow-x-auto`). Barisan tombol memakai `flex-wrap`. Uji `layout.spec.ts` menjaganya.

**D64. Kebijakan izin peramban menolak kamera.** Pemindai barcode bukan bagian rilis ini; saat
nanti dibuat, izin kamera dibuka untuk halamannya saja. Ubah: `next.config.ts`.

**D65. Cloudflare Tunnel menjadi pintu masuk utama; Caddy dengan Let's Encrypt jadi alternatif bila
ada IP publik.** Alasan: tablet BA dan kantor tidak bisa diandalkan punya IP publik tetap atau
bebas CGNAT, dan tunnel tidak membuka port di router. Pemeriksaan CGNAT ada di `docs/DEPLOY.md`
bagian 0. Citra `cloudflared` memakai tag `latest` karena konektornya harus mengikuti Cloudflare.

**D66. `docs/contoh_laporan_guardian.csv` dibuat oleh `scripts/gen-guardian-sample.ts` dari data
contoh**: nama ditulis dengan huruf besar, awalan "GUARDIAN" dan singkatan seperti laporan sungguhan,
sebagian produk tidak ada di laporan, sebagian jumlahnya di bawah atau di atas klaim, dan satu
produk asing. Ubah: jalankan ulang skrip setelah `seed:dummy` untuk bulan lain.

**D67. Semua elemen yang diketuk BA berukuran paling kecil 48 px, dan diuji.** Pengecualian satu-
satunya adalah tautan "Lewati ke konten utama" yang hanya tampil saat mendapat fokus papan ketik.
Tombol "Keluarkan" pada daftar perangkat dan baris yang dibatalkan di log penjualan diperbaiki
(kontras warna, bukan transparansi).

## Revisi 1

**D68. Daftar toko asli diimpor lewat skrip dari berkas Excel pemilik (`pnpm master:import`).**
Berkas "COVERAGE BA" berisi nama toko, area dan nama BA. Aturan: area menjadi wilayah (nama persis
seperti di berkas, huruf besar), toko menjadi outlet dengan nama persis seperti di berkas (nama SAP
yang sama dengan yang dipakai laporan Guardian, jadi pencocokan nama lebih mudah), kota diisi dari
area dengan huruf judul, dan BA yang namanya tertulis menjadi akun BA (nama pengguna dari namanya,
misalnya `syafika.yahya`) pada wilayah toko tempat namanya tertulis. Baris di area ONLINE (kanal
e-commerce, kantor pusat, nomor situs cadangan) dilewati karena bukan konter tempat BA berdiri.
Skrip memakai pengimpor yang sama dengan layar Data master dan Pengguna, jadi semua baris masuk audit
log, aman dijalankan ulang, dan kata sandi sementara hanya tampil sekali (dan ditulis ke berkas yang
diabaikan git bila diminta). Toko tempat nama BA tertulis hanya keterangan: BA memilih outlet tiap
hari dari semua outlet di wilayahnya. Berkas asli dan berkas kredensial tidak masuk git. Kode situs
SAP (lembar `Sheet1`) belum disimpan karena tabel outlet belum punya kolom kode (D10); bila laporan
Guardian ternyata memakai kode, tambahkan kolom itu lewat migrasi. Dari 79 baris, 73 toko masuk (18 wilayah) dan
6 dilewati; hanya 4 BA yang namanya tertulis di berkas. Ubah: `src/domain/store-list.ts`, `scripts/import-master.ts`.

**D69. Nama produk: Retail Tracker, subnama Uriage Retail Productivity Tracker.** Nama dan subnama
ada di satu tempat (`id.app` di `src/lib/i18n/id.ts`) dan dipakai oleh judul halaman (format
"Nama halaman | Retail Tracker"), header, halaman masuk, ganti kata sandi dan aktivasi 2FA (nama
besar dengan subnama di bawahnya; topbar ponsel hanya memuat nama), manifest PWA (`name` dan
`short_name` "Retail Tracker", `description` berisi subnama), penerbit TOTP, nama berkas ekspor
(`retail-tracker-...`) dan judul OpenAPI. Nama internal tidak diganti (database, peran database,
layanan Compose, header `X-Requested-With`, nama paket, cookie). Aturan `old-app-name` di
`scripts/check-rules.ts` menggagalkan verify bila nama lama muncul lagi di `src/`. Catatan: penerbit
TOTP yang baru hanya berlaku untuk pendaftaran baru; akun yang sudah terdaftar tetap bekerja, hanya
nama di aplikasi autentikatornya masih nama lama sampai didaftarkan ulang.

**D70. Ikon baru dibuat dari satu sumber SVG (`src/lib/brand-icon.ts`) oleh `pnpm icons:generate`.**
Tanda: ubin clay biru dengan tiga batang naik dan garis tren, karya sendiri tanpa logo atau warna
khas Uriage atau Guardian. Skrip memakai Chromium milik Playwright (tanpa paket gambar baru) dan
menulis `public/icons` (SVG, 32, 192, 512, maskable 512, apple-touch) dan `public/favicon.ico`.
Berkas hasilnya ikut di git supaya build tidak butuh peramban. Ikon maskable memasukkan tanda ke 66
persen tengah (zona aman). Label layar utama "Retail Tracker" (14 huruf) bisa terpotong di sebagian
peluncur Android; ini belum diuji di tablet nyata. Ubah: warna di `brand-icon.ts`, lalu jalankan skrip.

**D71. Hitungan 0 adalah isian sah dan tampil berbeda dari "belum dihitung".** Server sejak awal
menerima 0 (tes unit dan integrasi membuktikannya). Di layar, tombol kurang kini aktif dari keadaan
"belum diisi" dan mendarat di 0 (sebelumnya mati sampai angka diketik, penyebab yang paling mungkin
dari laporan "tidak bisa memasukkan 0" di tablet; belum bisa dibuktikan di perangkat nyata karena
pengetikan 0 lewat papan ketik berfungsi pada semua uji otomatis). Setiap baris hitung menyatakan
"Belum diisi" (ikon putus-putus) atau "Kosong" (ikon kotak terbuka), ringkasan menyebut jumlah
produk kosong, dan layar Jual menandai produk yang stok awalnya 0 ("Stok awal 0") tanpa
memblokirnya, karena restock tidak dicatat di sistem ini. `GET /today` mengirim `openingZero`.

**D72. Pergantian tema dilakukan sepenuhnya di peramban.** Penyebab patah-patah, hasil membaca
kodenya: tombol memanggil server action yang menulis cookie, dan setiap server action yang menulis
cookie membuat Next merender ulang halaman (termasuk grafik) di tengah pergantian. Perbaikan:
`data-theme` diganti langsung di `<html>`, cookie ditulis oleh peramban (`themeCookie`, tema bukan
rahasia), `<meta name="theme-color">` ikut berubah dan mengikuti tema sistem secara langsung, dan
peramban yang punya View Transitions menggambar satu pudar untuk seluruh halaman (tanpa kerja di
thread utama). Cadangan untuk peramban lain: kelas `theme-changing` sekitar 300 ms yang membuat semua
properti warna bertransisi serempak. Reduced motion mengganti seketika. Cookie tetap dibaca server
agar tidak ada kilatan saat muat awal. Tes e2e (`theme.spec.ts`) memeriksa tanpa muat ulang, tanpa
permintaan ke server, tanpa pelanggaran CSP, dan tanpa long task di atas 100 ms pada CPU 4x lebih
lambat (tes pengukuran waktu ini boleh mengulang bila empat peramban berbagi satu CPU). Ubah:
`src/lib/theme-client.ts`.

**D73. Palet clay memakai nilai awal dari revisi dengan tiga penyesuaian.** (1) `primary` terang
digelapkan dari `#3F5FD0` ke `#3B5BCC` karena pada pil `secondary` (`#DDE5F8`) rasio kontrasnya
4,43, di bawah 4,5; pasangan primary dengan secondary dan muted kini diuji. (2) `border` dibuat
lembut (`#C5CEE6` terang, `#323C5E` gelap) dan hanya menjadi garis pemisah; batas kontrol yang
harus 3:1 dipegang `input` (`#7281A8`, `#6C7AA3`) dan `ring`. Tabel revisi memberi satu nilai untuk
border dan input, yang bila dipakai pada setiap garis membuat tampilan berat. (3) `accent` menjadi
latar teal lembut dan teks teal (`#17756C`, `#6FD6C8`) ada di `accent-foreground`, supaya `bg-accent`
yang dipakai komponen shadcn tetap berarti. Baris daftar padat (31 produk, baris transaksi) tanpa
bayangan, sesuai aturan data padat. Ubah: `src/styles/tokens.css`.

**D74. Navigasi bawah memakai satu pil yang bergeser, bukan latar per entri.** Hanya `transform`
dan `opacity` yang bergerak. Sheet "Lainnya" kini dikendalikan (`open` di state) dan menutup saat
rute berubah, saat salah satu menu dipilih, dan saat Esc.

**D75. Dialog konfirmasi dan toast dibuat sendiri, tanpa dependensi baru.** Satu penyedia di tingkat
akar (`components/feedback/feedback-provider.tsx`) menyediakan `useConfirm()` (`confirm`, `decide`
untuk dua tombol, `ask` untuk alasan tertulis; semuanya janji) dan `useToast()`. Dialog memakai
Radix Dialog yang sudah ada: lembar bawah di ponsel, dialog tengah di layar lebar, masuk dan keluar
dengan animasi, fokus terkunci, Esc membatalkan, fokus kembali ke tombol yang membuka, pilihan paling
aman (Batal) yang memegang fokus, beberapa pertanyaan antre. Toast: `role="status"` (galat
`role="alert"`), hilang sendiri dalam 4 detik (galat menunggu ditutup), paling banyak 3, di atas bar
bawah di ponsel (tinggi bar aksi BA dibaca lewat `--bottom-ui`) dan di pojok kanan bawah di desktop.
Sonner ditolak sejak awal karena menyuntikkan `<style>` tanpa nonce; toaster sendiri lolos CSP.
Aturan `no-browser-dialogs` di `check-rules` melarang `window.confirm`, `alert` dan `prompt`.
Konfirmasi dipasang di: keluar akun (BA dengan antrean: jumlahnya dan nasibnya disebut, "Tunggu
sinkron" atau "Keluar tetap"), KPI dan target (tanggal berlaku, koreksi surut, salin), hari tidak
bekerja (tambah dan hapus), akun (buat, ubah, nonaktifkan), data master (nonaktifkan), pengaturan
(simpan dan kembalikan), finalisasi Guardian, simpan impor CSV, tutup hari kerja BA, void dengan
alasan, dan perangkat serta kode pemulihan. Tanda anomali Abaikan memakai toast dengan Urungkan
(status BARU kini boleh ditulis untuk itu). Layar hitung stok dan catat penjualan tidak berubah:
simpan langsung, dengan Batalkan 5 menit.

**D76. Anggaran elemen yang menempel: paling banyak 28 persen tinggi ponsel potret, diuji.** Baseline:
panel filter dasbor memakai 42 persen layar sendirian. Perbaikan: baris filter satu baris (chip yang
bisa digulir dan tombol Filter, isinya di lembar atau popover); bar atas meluncur pergi saat menggulir
ke bawah dan kembali saat ke atas (`data-topbar`) dan tidak menempel pada layar lebih pendek dari 700
px; baris filter menempel hanya di layar setinggi itu; judul range di daftar hitung tidak lagi
menempel (bersama bar atas, bar aksi dan navigasi ia melewati batas pada layar 740 px); baris
kemajuan hitung pindah dari bar aksi ke halaman; label bar bawah dasbor "Perlu dilihat" menjadi
"Perhatian" (dua baris tidak boleh). `tests/e2e/fit.spec.ts` mengukur halaman-halaman utama pada
320x568, 360x740, 390x844 dan 412x915: diam, setelah menggulir, dan sedikit menggulir balik (kasus
terburuk: bar atas kembali sementara baris filter menempel).

**D77. Halaman galat dan keadaan khusus.** `not-found.tsx` (404), `forbidden.tsx` (403, lewat
`forbidden()`, memakai `experimental.authInterrupts`), `error.tsx` per segmen (hanya bagian yang gagal
yang diganti, bar dan navigasi tetap), `error.tsx` akar dan `global-error.tsx`, `/gangguan` (basis data
tidak terjangkau, memeriksa `/api/ready` tiap 8 detik dan kembali sendiri), `/pemeliharaan`
(`MAINTENANCE=on`: proxy menulis ulang halaman ke sana dengan status 503 dan API menjawab 503 JSON,
`/api/health` dan `/api/ready` tetap hidup), halaman offline PWA. Tombol utama mengikuti peran (BA ke
Hari Ini, Manager dan SPV ke dasbor, belum masuk ke halaman masuk). Layar menampilkan "Kode kesalahan"
yang bisa disalin (digest Next atau `x-request-id`), tidak pernah stack atau SQL; `onRequestError` di
`instrumentation.ts` mencatat rinciannya di log server. Peran dicek di layout dasbor sebelum halaman
mulai mengalir (daftar menu menentukan, `rolesForDashPath`, entri paling spesifik menang), supaya
halaman terlarang menjawab status 403 sungguhan. Rute `uji-galat` hanya hidup bila `E2E_ROUTES=on`.
401 pada navigasi halaman tetap pengalihan ke Masuk; di dalam aplikasi, 401 dari permintaan atau
pengalihan yang tidak diminta membuka dialog "Sesi berakhir" (`SessionWatcher`).

**D78. Skala padat untuk dasbor di bawah 640 px.** Layar BA tetap besar dan lega. Dasbor memuat lebih
banyak, jadi judulnya mengalir dengan lebar layar (`clamp`), kontrolnya 44 px (bukan 48), padding kartu
lebih rapat, teks tidak pernah di bawah 12 px (`.dash-dense` di `globals.css`, tanpa layer supaya
menang atas utilitas komponen). Kartu ringkasan 2 kolom di ponsel, 3 di tablet, 5 di desktop (kartu
ganjil terakhir selebar baris di ponsel). Filter berpasangan berbagi baris. Tabel lebar tetap tabel
yang digulir di dalam wilayahnya (agar tes dan pembaca layar tetap berfungsi) dengan kolom pertama
menempel di ponsel; mengubahnya menjadi daftar kartu per tabel adalah opsi bila nanti terasa kurang.
Kartu di dalam panel memakai bayangan datar.

**D79. Pendaftaran 2FA dalam empat langkah.** `/aktifkan-2fa` kini berjalan bertahap: pasang aplikasi,
pindai kode (atau salin kunci), masukkan kode pertama, simpan kode pemulihan, dengan penanda "Langkah n
dari 4" (angka dan kata, tanda centang untuk langkah selesai). Rahasia dibuat sekali per kunjungan
halaman (kembali ke langkah sebelumnya tidak membuat rahasia baru, diuji). Kode pemulihan bisa disalin,
diunduh sebagai `.txt` atau dicetak (CSS cetak hanya mencetak kode), dan tombol "Selesai" baru aktif
setelah kotak "Saya sudah menyimpan" dicentang, karena kode tidak pernah ditampilkan lagi. Kartu 2FA di
halaman akun memakai komponen kode pemulihan yang sama. Daftar pengguna menampilkan status 2FA sebagai
ikon, warna dan kata ("Aktif" / "Belum aktif"). Passkey tidak dibangun; dicatat sebagai opsi
berikutnya di laporan.

**D80. Perangkat tepercaya (lewati kode 2FA).** Manager dan SPV bisa mencentang "Ingat perangkat ini
selama N hari" di langkah kode. Server menyimpan baris di `trusted_devices` (hanya SHA-256 token; token
asli hanya ada di cookie `uriage_device`, HttpOnly, SameSite=Lax, Secure di HTTPS, umur N hari) dan
mengaudit `auth.device_trusted`. Aturan: (1) kata sandi tetap selalu diperiksa; (2) hanya kode TOTP
asli yang boleh mendaftarkan perangkat, kode pemulihan tidak (ponsel mungkin hilang); (3) token milik
satu akun tidak berlaku untuk akun lain; (4) masa berlaku tetap sejak dibuat (tidak diperpanjang saat
dipakai, supaya paparan ada batasnya), hanya `last_used_at` yang bergerak; (5) semua perangkat sebuah
akun dicabut otomatis saat kata sandi diganti atau direset, 2FA direset, peran berubah atau akun
dinonaktifkan (audit `auth.devices_revoked` dengan alasan); (6) pemilik melihat dan mencabut
perangkatnya sendiri di halaman akun (`GET /auth/trusted-devices`, `DELETE /auth/trusted-devices/{id}`,
id akun lain terlihat seperti "tidak ada"); (7) baris tidak pernah dihapus, hanya `revoked_at` (hak
DELETE dan TRUNCATE dicabut dari `uriage_app`). Pengaturan Manager `trusted_device_days`: bawaan 14, 0
mematikan fitur (tidak ada perangkat baru dan yang lama tidak berlaku), maksimum 90. Cara mengubah:
Pengaturan > Keamanan. Risiko yang diterima: tablet atau laptop bersama; teks login memberi petunjuk
"jangan dicentang di perangkat bersama".

**D81. Serah terima akun.** Dialog kata sandi sementara punya tombol "Salin petunjuk login": teks siap
tempel berisi alamat, nama pengguna dan kata sandi sementara (bentuk "kamu" untuk BA, netral plus
langkah 2FA untuk Manager dan SPV). Hasil impor BA bisa diunduh sebagai CSV (`akun-baru.csv`, BOM UTF-8,
sel yang diawali `=`, `+`, `-`, `@`, tab atau CR diberi apostrof agar Excel tidak menjalankannya).
Kata sandi sementara hanya hidup di memori halaman dan file yang diunduh pengguna; tidak ada yang
disimpan atau dikirim ke mana pun. Berkas CSV itu berisi rahasia: hapus setelah dibagikan.

**D82. `TRUSTED_PROXY`: dari mana alamat klien diambil.** Penguncian masuk dan pembatas laju memakai alamat
klien, dan alamat itu hanya boleh diambil dari header yang bisa dipercaya. Pengaturan `TRUSTED_PROXY`
(`cloudflare`, `caddy`, `none`; bawaan `none`, di Compose bawaan `cloudflare`) memilih satu header:
`cloudflare` membaca `CF-Connecting-IP` saja (Cloudflare mengganti nilai kiriman klien), `caddy` membaca
entri TERAKHIR `X-Forwarded-For` (alamat yang dilihat Caddy sendiri; entri di kirinya tulisan klien), `none`
tidak percaya apa pun dan alamat dianggap tidak diketahui. Hanya alamat IP yang sah diterima, dan
`X-Real-IP` tidak pernah dipakai. Dulu kode membaca entri terakhir `X-Forwarded-For` untuk semua, yang
benar di belakang Caddy tetapi bergantung pada keberuntungan di belakang Tunnel. Dengan `none` batas per
alamat berbagi satu keranjang (aman, hanya kurang halus) dan kunci per alamat tidak jalan; kunci per nama
pengguna tetap bekerja. Diuji: `tests/unit/client-ip.test.ts`, `tests/integration/security.test.ts`.
Mengubah: `.env` lalu mulai ulang `app`.

**D83. Kunci masuk per alamat menghitung nama pengguna, bukan percobaan.** Satu orang yang menebak satu
akun dihentikan oleh kunci nama pengguna (5 kegagalan, 15 menit). Kunci alamat baru aktif bila ada 10 nama
pengguna BERBEDA yang gagal dari alamat yang sama dalam 15 menit (`IP_USERNAME_LIMIT`): itu penyapuan
banyak akun. Alasannya: kantor pusat berbagi satu alamat, dan dengan hitungan percobaan biasa satu orang
yang salah ketik berulang kali bisa mengunci rekan-rekannya. Penyerang dengan header palsu tidak bisa
lepas (lihat D82) dan tidak bisa mengunci alamat orang lain. Mengubah: `IP_USERNAME_LIMIT` di
`src/server/auth/login.ts`.

**D84. Isian berlebih ditolak.** Badan permintaan yang membawa kolom yang tidak dikenal skema (mis. `role`,
`passwordHash`, `price`, `serverTime`) dijawab 400 `VALIDATION_FAILED` dengan nama kolomnya (tanpa
nilainya), bukan diam-diam dibuang. Dilakukan di satu tempat (`route()`, membandingkan JSON yang dikirim
dengan hasil parse, juga untuk objek bersarang), jadi berlaku untuk semua rute dan skema baru. Pengaturan
dengan kunci yang tidak dikenal juga ditolak di layanan. Tes: `security.test.ts`, `upload-safety.test.ts`.

**D85. Unggahan dan badan permintaan dibatasi sebelum dibaca penuh.** (1) Badan dibaca bertahap dan
dihentikan begitu melewati batas (1,5 MB untuk JSON, 5 MB untuk berkas), tidak lagi ditampung dulu lalu
dicek. (2) Berkas XLSX adalah arsip zip: daftar isinya dibaca tanpa membuka (`zip-guard.ts`) dan ditolak
bila mengembang lebih dari 60 MB, berisi lebih dari 200 berkas, atau zip64 (bom zip). (3) Setelah dibaca:
maksimal 100.000 baris, 100 kolom, 1.000.000 sel dan 1.000 karakter per sel. (4) Berkas zip yang
dinamai `.csv` dan teks yang dinamai `.xlsx` ditolak dari isinya, bukan dari namanya. (5) Nama berkas
dibersihkan (tanpa folder, karakter kendali, pengarah teks, tanda `<>"|?*`), 120 karakter. (6) Satu
pengguna maksimal 6 unggahan per menit.

**D86. Rumus di berkas ekspor dinetralkan.** Alasan batal yang diketik BA dan nama yang diisi pengguna
mengalir ke berkas CSV dan Excel yang dibuka Manager di Excel. Sel teks yang diawali `=`, `+`, `-`, `@`,
tab atau CR diberi awalan `'` (`neutralizeCell`, satu fungsi untuk ekspor dan daftar akun baru). Angka
tidak disentuh. Tes dengan muatan berbahaya di `export-safety.test.ts`.

**D87. Aturan cocok-otomatis nama Guardian.** Produk dicocokkan tanpa bertanya hanya bila: nama sama
setelah normalisasi (atau alias tersimpan), ATAU skor 0,90 ke atas DAN unggul dari pilihan kedua minimal
0,05 (pengaturan `guardian_match_margin`, 0,01 sampai 0,30) DAN angkanya persis sama ("50 ml" sama
"50ml", tetapi bukan "150 ml", dan ukuran di satu sisi saja tidak cukup). Outlet yang belum punya alias
SELALU dikonfirmasi orang kecuali cocok persis setelah normalisasi, karena outlet bersaudara ("Mall 1",
"Mall 2") mirip. Singkatan (huruf berurutan, minimal 4 huruf, mis. "cnth" untuk "contoh") dihitung
sebagian pada skor tetapi tidak pernah cukup untuk cocok-otomatis. Layar konfirmasi menampilkan tiga saran
dengan kata pembeda yang ditebalkan. Kumpulan uji emas: `tests/fixtures/matching-golden.json`, 64 nama
(47 produk dan 17 outlet), hasil: 38 diputuskan sendiri (34 persis, 4 otomatis), 26 ke orang, nol salah
cocok otomatis. Kalau kumpulan uji diperluas dan ada salah cocok, perketat dulu aturan angka, lalu naikkan
`AUTO_MATCH_SCORE`.

**D88. Pengimpor Guardian yang tahan berkas berantakan.** Pratinjau 20 baris. Baris judul dicari di 15
baris pertama dan bisa dipilih. Baris TOTAL, SUB TOTAL, JUMLAH dilewati dan dihitung. Angka ala Indonesia
("1.234") dan Inggris ("1,234") dibaca, juga dengan pecahan nol. Retur ("-5" atau "(5)") dijumlahkan bersih
per pasangan outlet dan produk, jumlah baris retur ditampilkan, dan bila retur lebih banyak dari penjualan
hasilnya 0 dengan catatan. Spasi tak terputus dan karakter lebar nol dibuang. Tanggal: ISO, dd/mm/yyyy,
dd/mm/yy, "5 Okt 2026" dan serial Excel. Baris bertanggal di luar bulan dihitung dan ditampilkan, dengan
peringatan bila berkas memuat lebih dari satu bulan. Berkas XLSX berlembar banyak: pemilih lembar
(bawaannya lembar dengan baris terbanyak). Pilihan "isi turun" untuk nama outlet yang hanya muncul di baris
judul kelompok (sel gabungan sudah terisi sendiri oleh pembaca). Format pivot (produk di baris, outlet di
kolom) dikenali dan dijelaskan cara mengubahnya; tidak dibaca. Pembaca CSV memilih pemisah dari 30 baris
pertama (judul laporan tanpa pemisah tidak lagi menyesatkan). `pnpm tsx --env-file=.env
scripts/gen-guardian-sample.ts 2026-09 --messy` membuat contoh berantakan (CSV, XLSX berlembar banyak, pivot)
yang juga dipakai tes.

**D89. Hari kerja yang terlewat, dan buka kembali.** `POST /shifts/{id}/reopen` (Manager, alasan wajib,
audit sebelum dan sesudah) sudah ada tetapi belum tercatat; kini tercatat dan diuji, dan ada di panduan
Manager. BA yang lupa menutup hari kemarin boleh membuka hari baru: hari lama tetap terbuka, tampil di
layar Hari Ini sebagai hari yang belum ditutup, dan menjadi bendera "Hari kerja tidak ditutup" setelah
sehari penuh berlalu. Isian stok awal otomatis memakai stok akhir TERAKHIR yang benar-benar dihitung di
outlet itu. Baru: Manager bisa "Tutup atas nama BA" (`POST /shifts/{id}/close`, alasan wajib, diaudit
sebagai `shift.closed_by_manager`). Hari itu ditutup TANPA hitungan stok akhir, karena tidak ada yang
menghitung, dan penjualannya tidak berubah; hari seperti itu tidak dipakai sebagai isian stok awal
berikutnya. Stok akhirnya bisa ditambahkan kemudian lewat Koreksi stok (alasan wajib). Outlet bawaan di
layar mulai hari adalah outlet yang terakhir dipakai BA (sudah ada, kini diuji), kecuali ia sedang dipakai BA
lain hari itu.

**D90. Pembatas laju terpusat, dan apa yang dilihat orang.** Semua batas ada di satu berkas
(`src/server/http/limits.ts`): 900 permintaan per menit per alamat (hanya bila alamat diketahui, D82), 60
per menit dari satu alamat tanpa sesi yang sah (tebak-tebakan, tab basi), 120 perubahan per menit per
pengguna, 30 perubahan tanpa sesi per alamat (masuk), dan jatah tambahan per pengguna per menit untuk
yang berat: 8 unduhan, 120 kueri dasbor, 6 unggahan Guardian (`limit` pada rute). Jawabannya 429
`RATE_LIMITED` dengan `Retry-After` dan pesan "Coba lagi dalam N detik". Di layar: satu pemberitahuan
(tidak untuk tiap permintaan yang ditolak), tombol masuk dan tombol ekspor nonaktif dengan hitung mundur
("Tunggu 7 dtk"), dan catatan BA di antrean offline sudah diperlakukan sebagai kegagalan sementara yang
dicoba lagi (bukan hilang). Ekspor kini diunduh lewat `fetch` (bukan tautan) supaya penolakan terbaca
sebagai pesan, bukan halaman JSON. Polling dasbor diberi jitter plus minus 15 persen supaya beberapa tab
yang dibuka bersamaan tidak selalu bertanya pada detik yang sama. Penghitung ada di memori proses (satu
instansi); bila nanti ada replika, harus pindah ke basis data (`docs/SCALING.md`). `RATE_LIMIT_FACTOR`
(1 sampai 1000, bawaan 1) hanya untuk menyerang server uji dengan pemindai; jangan pernah diisi di server
sungguhan (tidak ada di `docker/compose.yml`).

**D91. Tidak ada load balancer; batas sumber daya, bukan replika.** Diukur (`docs/SCALING.md`): satu proses
`app` memenuhi semua ambang pada beban 20 kali BA sungguhan dan pada 5 kali lipat beban itu, rendam 30
menit tanpa kebocoran dan tanpa galat. Pada lonjakan 100 penulis sekaligus hanya tulis penjualan yang
melewati 300 ms (393 ms) dan hambatannya satu inti CPU Node; menambah kolam koneksi menjadi 20 justru
memperburuk (p95 1,3 detik), jadi kolam tetap 10. Load balancer di depan satu server tidak menambah
ketersediaan. Yang dipasang: `restart: unless-stopped`, batas kontainer `app` (640 MB, 1,5 CPU, 256 proses,
V8 384 MB), `db` 1 GB, `init: true` dan `stop_grace_period` (20 dan 30 detik), log berputar, `/api/health`
(liveness) dan `/api/ready` (kesiapan) terpisah, dan penutupan halus saat SIGTERM oleh Next (listener
ditutup, permintaan yang berjalan selesai). Kapan dan bagaimana menambah replika: `docs/SCALING.md`.
Tidak ada cache server untuk `analytics/live`: tiga dasbor yang polling tiap 15 detik hanya membebani 20
sampai 40 ms per permintaan. Tidak ada indeks baru: kueri terberat pada setahun data 50 ms atau kurang.
Satu perbaikan terukur: ekspor log penjualan memakai satu kueri (bukan satu per 100 transaksi), ekspor Excel
setahun turun dari sekitar 6 detik ke 1,4 detik (ambang 5 detik).

**D92. Temuan pemindai dan apa yang dilakukan.** (1) Semgrep: AES-GCM tanpa panjang tag di
`secrets.ts` (Node menerima tag yang dipotong sampai 4 byte); kini panjang tag 16 byte dinyatakan dan tag
yang lebih pendek ditolak (tes). (2) Schemathesis: tanggal seperti `0000-00-00` lolos pola lalu menjadi 500
di PostgreSQL pada 8 rute; kini `dateText()` hanya menerima hari nyata tahun 2000 sampai 2099 dan
`monthText()` tahun 2000 sampai 2099 (tes regresi di semua rute bertanggal). (3) Trivy: npm dan corepack
bawaan citra dasar membawa `undici` dan `brace-expansion` yang rentan; keduanya dibuang dari citra
`runner` (tidak dipakai saat berjalan), temuan Node.js menjadi 0. (4) `TRACE` dijawab 500 polos tanpa
memantulkan isi oleh Next sebelum kode kita berjalan; tidak bisa dicegat di aplikasi, jadi Caddy menolaknya
(405) dan ada tes bahwa isi permintaan tidak pernah kembali. Diterima dengan alasan: lihat
`docs/reports/SECURITY_REPORT.md`.

**D93. Yang ditemukan uji kekacauan dan diperbaiki.** (1) Empat unduhan Excel setahun sekaligus membuat
proses `app` kehabisan memori (heap 384 MB) dan mati: berkas Excel kini ditulis baris demi baris (penulis
streaming ExcelJS), paling banyak dua berkas dibuat bersamaan dan tiga menunggu, sisanya diminta mencoba
lagi 5 detik kemudian (`Gate`), dan satu unduhan paling banyak 100.000 baris. (2) Saat basis data tidak
terjangkau API menjawab 500 polos; kini 503 `SERVICE_UNAVAILABLE` dengan `Retry-After` dan pesan "Tidak ada yang
hilang". (3) Setelah SIGTERM, Next menunggu koneksi keep-alive (65 detik) sehingga Docker membunuhnya pada
detik ke-20: kini permintaan API yang berjalan dihitung dan aplikasi keluar sendiri (kode 143) sesudah
yang terakhir selesai, paling lama 15 detik (`server/shutdown.ts`). (4) Sesi diganti baru saat ganti kata
sandi. Catatan Docker Desktop (Windows): `docker stop` membuat port yang diterbitkan memutus koneksi yang
sedang dilayani; ujinya memakai `docker kill -s TERM` (sinyal yang sama), di server Linux tidak berlaku.

**D94. Kamus teks dasbor dipisah dari kamus bersama untuk anggaran JavaScript BA.** Anggaran: JavaScript awal
halaman BA paling banyak 15 persen di atas baseline (230.069 byte). Setelah tahap 3 sampai 6 angkanya
231.714 byte, karena seluruh kamus teks (termasuk 26 KB teks dasbor) ikut dikirim ke tablet BA. `id` kini tanpa
teks dasbor; layar dasbor memakai `idStaff` (`id` ditambah `dash`, `src/lib/i18n/id-staff.ts`). Dua kamus kecil
yang dipakai bersama (`conflict`, `validation`) pindah ke `id`. Hasil: 225.336 byte (+12,6 persen). Menambah
teks dasbor tidak lagi menambah beban BA; teks baru yang dipakai BA masuk ke `id`, `id-ba` atau `id-confirm`.

## Revisi 2: Tractivity (pilot test)

**D95. Nama produk Tractivity, subjudul Regenesis Retail Productivity Tracker.** Menggantikan D69. Nama ditulis
satu kali di `src/lib/brand.ts` (`BRAND.name`, `BRAND.subtitle`); kamus teks, manifes, penerbit TOTP, judul
OpenAPI, nama berkas ekspor (`tractivity-...`) dan dialog keluar membacanya dari sana, dan aturan `old-app-name`
di `pnpm check:rules` kini menolak nama lama ("Retail Tracker", "Uriage Retail", `retail-tracker`) di `src/` dan
`tests/`. Nama internal tidak berubah (basis data `uriage`, peran, layanan Compose, header `X-Requested-With:
uriage-ba`, awalan kuki): mengubahnya merusak instalasi dan tidak menguntungkan siapa pun. Penerbit TOTP berubah:
akun 2FA yang sudah terdaftar tetap bekerja (kuncinya sama), hanya namanya di aplikasi autentikator tetap yang
lama sampai didaftarkan ulang. Halaman masuk menampilkan logo dan nama sejajar dan di tengah (`BrandLockup`),
dengan subjudul kecil di bawahnya.

**D96. Dua tema, terang sebagai bawaan; filter dasbor tidak melayang.** Mode "ikuti sistem" dihapus. Kuki `theme`
yang berisi `system` atau yang tidak dikenal dibaca sebagai terang, server selalu menulis `data-theme`, dan blok
`prefers-color-scheme` di `tokens.css` dihapus: kunjungan pertama selalu terang, apa pun pilihan perangkat. Tombol
tema bergantian terang dan gelap. Baris filter dasbor tidak lagi `sticky` dan tidak lagi membuka jendela mengambang
(popover atau lembar bawah): bidangnya tampil langsung di halaman dan ikut bergulir. Di layar lebar semua bidang
terlihat; di ponsel satu tombol "Filter" membuka dan menutup bidang yang sama di tempat (mendorong halaman ke bawah,
bukan lapisan). Perubahan berlaku seketika, tanpa tombol "Terapkan".

**D97. Hijau perusahaan #17A57F dengan kontras AA.** `--primary` adalah #17A57F persis (isi tombol, chip, tanda).
Putih di atasnya hanya 3,1:1, jadi teks DI ATAS hijau memakai hijau tua `--primary-foreground` (#04231B, 5,3:1) dan
teks hijau DI ATAS permukaan terang memakai `--primary-text` (#0C6E53, 4,9 sampai 5,9:1). Tautan, judul merek,
navigasi aktif dan grafik memakai `--primary-text`. Biru di mana pun diganti hijau; "info" kini biru kehijauan.
Tema gelap: hijau lebih terang (#2EC9A0) di atas permukaan hijau gelap netral. `tokens-contrast` menguji semua
pasangan di kedua tema. Teks pendamping (`--muted-foreground`) dibuat lebih abu-abu selama masih 4,5:1.

**D98. Logo perusahaan.** `public/icons/logo-green.png` dipakai di tema terang dan `logo-white.png` di tema gelap
(dua gambar, stylesheet menampilkan yang cocok: tanpa kedipan, tanpa skrip). Ikon aplikasi (PWA, favicon, Apple)
memakai burung dari logo, dipotong oleh `pnpm icons:generate`, putih di atas ubin hijau. Folder yang dipakai
`public/icons/` (bukan `public/icon/`).

**D99. Data pelanggan pada penjualan.** Tabel baru `sale_customers` (satu baris per penjualan baru, hanya tambah):
nama dan nomor HP, atau `declined` (pelanggan tidak berkenan). Penjualan lama dan yang dimasukkan Manager tanpa data
itu tidak punya baris (status NONE). Alasan tabel terpisah: tabel `sales` tidak boleh berubah selain kolom
pembatalan, dan data pribadi lebih mudah dibatasi dan diaudit bila terpisah. Alur BA: tiap transaksi baru
menanyakan pelanggan dulu (nama dan HP, atau "Lewati, pelanggan tidak berkenan"), baru produk. Nomor dinormalkan di
server menjadi `+62...` (`src/domain/customer.ts`); nama dan nomor wajib berpasangan, salah satu saja ditolak. Hak
baca: Manager melihat nama dan nomor; BA melihat nama dan nomor yang disamarkan untuk penjualannya sendiri; SPV
hanya tahu ada atau tidaknya. Nama dan nomor tidak pernah masuk log audit (hanya `recorded`, `declined` atau
`none`). Koreksi penjualan oleh Manager memindahkan pelanggan ke penjualan pengganti. Ekspor `pelanggan` hanya untuk
Manager dan tercatat dengan penanda `personalData`. Rumus di nama dinetralkan di berkas ekspor.

**D100. Data Traffic.** Tabel `traffic_reports`, hanya tambah, satu baris per penyimpanan (revisi) per hari kerja:
orang yang datang ke toko, di-approach, melihat-lihat di counter Uriage, transaksi Uriage menurut kasir (boleh
kosong) dan catatan. Angka adalah total berjalan yang boleh BA perbarui sepanjang hari; revisi terbaru yang berlaku
dan yang lama tetap sebagai jejak. Aturan: di-approach dan melihat-lihat tidak boleh melebihi yang datang.
"Transaksi Uriage" dihitung dari catatan penjualan BA saat dibaca, tidak disimpan, supaya tidak menyimpang dari
penjualan; selisihnya dengan angka kasir ditandai di dasbor. Corong (datang, di-approach, melihat-lihat, membeli)
dihitung hanya atas hari yang diisi, dan jumlah hari kerja yang belum diisi dilaporkan. BA mengisi di `/ba/traffic`
(bisa offline lewat antrean yang sama); Manager dan SPV membaca di `/dasbor/traffic`. Koreksi oleh Manager belum
ada (bukan permintaan).

**D101. Cek stok toko oleh SPV.** Tabel `stock_visits` dan `stock_visit_items`, hanya tambah. SPV (atau Manager)
memilih toko, menghitung stok rak untuk produk yang dihitung saja, dan boleh mencentang "sarankan restock ke
Guardian" (lampu hijau untuk Manager). Ini pembacaan, bukan manajemen stok: tidak ada yang ditambah atau dikurangi.
Batas "menipis" adalah pengaturan `low_stock_units` (bawaan 3) dan nilainya disimpan bersama kunjungan, jadi
mengubah pengaturan tidak menulis ulang sejarah. Status toko di dasbor: RESTOCK (disarankan), LOW (ada produk
menipis), STALE (hitungan lebih tua dari `stock_visit_stale_days`, bawaan 14), NONE (belum pernah), OK; yang perlu
tindakan di atas, dan Ringkasan Manager menampilkan toko yang perlu restock. SPV membutuhkan sinyal untuk menyimpan
(isian tetap di layar bila gagal); antrean offline hanya untuk BA.

**D102. Ekspor lengkap untuk Manager.** `/dasbor/ekspor`: satu berkas Excel berisi semua data (satu lembar per
jenis), atau tiap jenis sebagai Excel atau CSV. Harian, per periode: log penjualan (kini dengan jam diambil,
pencatat dan, untuk Manager, pelanggan), pelanggan, data traffic (semua revisi), stok toko, hari kerja, stok harian
BA, peringkat, log audit. Penuh: pengguna (tanpa kata sandi atau kunci), outlet, produk, KPI, target. Hanya Manager:
pelanggan, pengguna, outlet, produk, KPI, target, log audit dan berkas "semua". SPV boleh data lapangan dan log
penjualan tanpa pelanggan. Setiap unduhan tercatat (jenis, jumlah baris, periode), tidak isinya.

**D103. Metadata tiap catatan.** Setiap catatan lapangan membawa dua jam dan pelakunya: `captured_at` (kapan dilihat
atau dihitung, jam perangkat yang dibatasi server; di luar batas wajar jam server dipakai), `recorded_at` (kapan
server menyimpan, resmi), `recorded_by`, `client_uuid` (percobaan ulang tidak menggandakan) dan `late` (tiba lebih
lambat dari `late_sync_minutes`, misalnya dari tablet yang sempat offline). Penjualan memakai `client_time` dan
`server_time` yang sudah ada. Dasbor dan ekspor menampilkan keduanya.

**D104. Desain mengikuti taste-skill untuk layar aplikasi, dengan satu pengecualian yang disengaja.** Dipakai:
angka besar sebagai tipe bukan ubin berikon, status = warna + ikon + kata, nol dicetak sebagai nol dan nilai hilang
sebagai strip, angka rata kanan dengan angka tabular, keadaan kosong, memuat dan galat di dalam blok, hijau hanya
pada data dan aksi. Tidak dipakai: aturan "tanpa bayangan" dan "tanpa gradien" skill itu, karena bahasa desain
claymorphism disetujui pemilik (Revisi 1) dan hanya warnanya yang diminta berubah. Folder `taste-skill/` masuk
`.gitignore` (alat, bukan kode aplikasi).

## Revisi 3: persiapan pilot dengan data nyata (D105 sampai D119)

**D105. Nama internal distandarkan ke tractivity.** Basis data `tractivity`, peran `tractivity_app` dan
`tractivity_migrator`, proyek Compose `tractivity`, gambar `tractivity` dan `tractivity-tools`, cookie
`tractivity_session`, header `X-Requested-With: tractivity`, nama IndexedDB `tractivity` dan penerbit
aplikasi autentikator "Tractivity". Alasan: pemilik meminta nama aplikasi seragam di mana pun orang atau perangkat
melihatnya (Docker, autentikator, log). Yang sengaja tidak diubah: label kripto `uriage-seal-v1` (mengubahnya membuat
data tersegel tidak terbaca) dan istilah produk Uriage. Akibat: sesi lama tidak berlaku dan instalasi lama harus
dibuat ulang (pilot belum punya data nyata, jadi tidak ada yang hilang). Cara mengubah: pencarian dan penggantian di
`docker/`, `drizzle/0002` sampai `0004`, `src/server/auth/sessions.ts`, `src/server/http/csrf.ts`,
`src/lib/api-client.ts`, `src/lib/offline/idb.ts` dan `tests/`; `pnpm check:rules` menolak nama lama.

**D106. Huruf: Fredoka, Quicksand dan angka Montserrat.** Judul, merek dan angka besar memakai Fredoka; teks memakai
Quicksand; angka dalam kolom memakai digit Montserrat (`Tractivity Figures`, `unicode-range` 0-9) karena Fredoka,
Quicksand dan Poppins tidak punya angka tabular (diukur di Chromium: lebar angka berbeda-beda). Pasangan Fredoka dan
Quicksand dipilih atas Poppins dan Montserrat karena bentuknya yang bulat cocok dengan claymorphism. Berkas ada di
`public/fonts` (tanpa CDN, lisensi OFL di `LICENSES.txt`), dimuat dengan `preload` dan cache setahun. Satu skala ukuran
(`globals.css`, `@theme`): tidak ada teks di bawah 13 px, tinggi baris tanpa satuan. Bobot dijepit di `fonts.css` supaya
tidak ada bold palsu. Digit Montserrat dipotong menjadi sepuluh glyph (9 KB dari 38 KB; sumbu bobot dan fitur `tnum` tetap, diperiksa lebar angkanya) dan ikut di-preload (`tests/unit/fonts.test.ts` menjaga berkas, ukuran dan preload). Cara mengubah: `src/styles/fonts.css`, `tokens.css` (`--font-*`) dan `public/fonts`.

**D107. Sistem warna satu keluarga.** Satu keluarga netral berwarna mint; hijau merek `#17A57F` hanya sebagai isi
(tombol, chip, penanda aktif), teks di atas hijau memakai `--primary-foreground`, teks hijau di permukaan memakai
`--primary-text` (putih di atas hijau hanya 3,1:1). `--secondary` adalah warna terpilih, `--accent` hover netral, sukses
dari keluarga merek, peringatan kuning tua, bahaya mawar, info teal dingin, plus token grafik (`--chart-*`). Tema gelap
hanya di bawah `:root[data-theme="dark"]`. Kontras diuji untuk setiap pasangan di kedua tema
(`tests/unit/tokens-contrast.test.ts`, `brand.test.ts`). Cara mengubah: hanya `src/styles/tokens.css`, lalu jalankan
pengujian kontras.

**D108. Dropdown dan pemilih tanggal buatan sendiri.** `Dropdown` (combobox dengan listbox, popover di laptop, lembar
dari bawah di ponsel, kotak cari mulai 8 pilihan) menggantikan `<select>` bawaan peramban; `NativeSelect` tetap sebagai
alias supaya layar lama tidak perlu ditulis ulang. `DateField` membuka kalender (Senin awal pekan, bulan dan tahun,
batas min dan maks, tombol hari ini dan hapus) dengan hitungan tanggal berbasis teks (tanpa zona waktu perangkat).
Alasan: kontrol bawaan terasa kaku dan tidak seragam di tablet Android. Tidak ada pustaka baru.

**D109. Pengalaman memuat.** Kerangka (skeleton) berbentuk seperti isi sebenarnya (kartu angka, tabel, grafik, daftar,
formulir) sehingga halaman tidak bergeser saat data tiba; bilah progres tipis di atas layar yang mengikuti permintaan
yang sedang berjalan (muncul setelah 350 ms supaya jawaban cepat tidak berkedip); tombol dengan `loading` menampilkan
pemintal dan menahan tekan kedua; `useAsync` punya `pollMs` untuk muat ulang diam-diam. Gerak dihentikan bila pengguna
memilih mengurangi gerak. Cara mengubah: `src/components/states/skeletons.tsx`, `feedback/top-progress.tsx`.

**D110. Paginasi 20 baris.** Semua tabel dan daftar panjang menampilkan paling banyak 20 baris per halaman
(`PAGE_SIZE`). Semua tabel memakai `SortableTable`, yang mengurutkan seluruh baris yang sudah dimuat lalu memagi
di klien; daftar dari server (penjualan, log audit, Perlu dilihat) dimuat bertahap dengan tombol "Muat lebih banyak"
ke tabel yang sama, jadi layar tetap menampilkan 20 baris dan jumlah halaman bertambah. Berganti halaman kembali ke
atas tabel; urutan baru kembali ke halaman 1.

**D111. Logo: hanya burung phoenix dan nama Tractivity.** Tulisan Regenesis dibuang dari logo. Burung digambar sebagai
topeng CSS dari satu berkas (`/icons/mark-white.png`), jadi warnanya mengikuti tema (hijau merek di terang, hijau lebih
muda di gelap) dan selalu sama dengan nama di sebelahnya; tingginya 1,6 kali tinggi huruf di setiap layar. Anak judul
"Regenesis Retail Productivity Tracker" ada di bawah logo di sidebar dan halaman masuk. Nama datang dari satu tempat
(`src/lib/brand.ts`).

**D112. Rangka dashboard tanpa header di laptop.** Permintaan pemilik: header dibuang di laptop; sakelar tema dan akses
akun pindah ke sidebar. Pemilik menulis "sidebar kanan", sedangkan sidebar yang ada ada di kiri: dipakai sidebar yang
ada. Sakelar "Mode gelap" tepat di bawah logo, lalu tombol "Cari halaman" (Ctrl K, D116), menu (yang sudah memuat
"Akun") dan nama serta peran orang yang masuk di dasar sidebar. Di ponsel, header hanya memuat logo dan tombol tema
(tanpa tombol akun; Akun ada di menu bawah). Aksi baris tabel yang banyak dipindah ke menu "aksi lain" (`RowActions`)
agar kolom tidak melebar. Tabel memakai lebar layar (bukan `min-w-max`) dan menggulir hanya bila ponsel terlalu sempit.
Cetak: bilah, filter dan tombol tersembunyi (`data-no-print`), kartu tanpa bayangan, kepala cetak berisi logo, nama
pencetak dan waktu (`PrintHeader`); kode pemulihan 2FA dicetak sendiri (`body.printing-codes`).

**D113. Kit tata letak.** Setiap halaman memakai `PageHeader` (judul, satu baris bantuan, catatan, aksi utama di kanan)
dan kartu berjudul memakai `Section` atau `Panel` dengan judul sebagai heading sungguhan di dalam kartu; `fieldset`
dengan `legend` di tepi kartu (yang tampak terpotong di Pengaturan) dihapus. Kontrol dashboard satu tinggi di mana pun
(44 px untuk isian, dropdown, tanggal dan tombol; 48 px untuk tombol besar) sehingga chip, dropdown dan tombol sejajar.
Kotak centang dan radio satu tampilan global (20 px, garis 3:1, hijau merek saat aktif). Cara mengubah: `src/components/layout`
dan blok `dash-dense` di `globals.css`.

**D114. Visualisasi data.** Grafik tren memakai garis lurus (hitungan harian bukan kurva yang dihaluskan) dengan isian
lembut; hari, minggu atau bulan yang masih berjalan digambar putus-putus dengan titik kosong dan tooltip "Masih
berjalan" sehingga setengah hari tidak tampak seperti anjlok. Grafik rata-rata bulanan menyorot bulan terbaru, memberi
nilai di atas batang dan mulai satu bulan sebelum penjualan pertama; tanpa data muncul keadaan kosong. Corong Data
Traffic ditulis sebagai empat baris bernama dengan batang sebanding (bukan empat ubin dan empat batang tanpa nama).
Setiap grafik punya tabel tersembunyi untuk pembaca layar. Animasi masuk lewat CSS, bukan animasi JS Recharts (yang
tidak tampak di bawah CSP ketat pada peramban tanpa kepala).

**D115. Panel "Langkah awal" di Ringkasan.** Hanya untuk Manager, dan hilang sendiri bila semua selesai: KPI aktif dengan
target (tanpa itu Capaian tidak punya yang dinilai), semua BA sudah pernah masuk, dan penjualan pertama. Dihitung di server saat halaman dibuat (`services/setup.ts`, diuji di `setup-status.test.ts`) sehingga ada di HTML pertama:
tanpa permintaan tambahan dan tanpa halaman yang bergeser.

**D116. Data nyata untuk pilot, tanpa demo.** `pnpm pilot:init` memuat 31 SKU dan pengaturan bawaan, wilayah dan outlet
dari lembar "COVERAGE BA" berkas Excel pemilik, akun BA, serta Manager dan SPV, memakai pengimpor dan layanan yang sama
dengan layar (jadi tercatat di log audit), dan menolak berjalan di basis data yang memuat data demo. Tanpa `--apply`
hanya memeriksa. Kata sandi sementara dicetak sekali dan ditulis ke berkas yang ditentukan (`secrets/`, diabaikan git);
tiap orang menggantinya saat masuk pertama, Manager dan SPV lalu memasang 2FA. Isi pilot: 4 BA (Nino, Desi, Syafika
Yahya, Bobi Sakadewo), Manager Ari Sulistianti, SPV "John Doe" (nama sementara karena nama aslinya belum diketahui;
ubah di halaman Pengguna), 18 wilayah, 73 outlet (enam baris area daring dilewati). Penjualan kosong. KPI dan target
sengaja tidak diisi: itu keputusan bisnis Manager, bukan tebakan kami (lihat D115). Berkas Excel dan berkas kata sandi
tidak masuk git.

**D117. Menu perintah dan halaman Bantuan.** Ctrl K (Cmd K di Mac) membuka pencarian halaman dan tindakan "ganti tema"
di dashboard; hanya jalan pintas ke yang sudah ada di menu, tidak mengubah data. Halaman Bantuan (`/ba/bantuan`,
`/dasbor/bantuan`) berisi tanya jawab yang membuka di tempat (`<details>`, tanpa skrip) untuk BA (kamu) dan untuk
Manager atau SPV (Anda), ditautkan dari halaman Akun. Isinya di `src/lib/i18n/id-help.ts`; ubah di sana bila layar berubah.

**D118. Uji tautan.** `tests/e2e/links.spec.ts` membuka setiap halaman setiap peran, mengikuti setiap tautan di
dalamnya dan gagal bila ada yang menjawab galat, menuju "#", keluar dari aplikasi, atau membuka tab baru tanpa
`rel="noopener"`; juga membuktikan menu tiap peran tidak menawarkan halaman yang tidak boleh dibukanya.

**D119. Format laporan baku.** Setiap berkas Excel: kepala berwarna hijau merek dengan tinta gelap, dibekukan dan
berfilter, format angka per kolom (bilangan bulat `#,##0`, pecahan `#,##0.0`), lebar kolom otomatis, properti berkas
(pembuat Tractivity), dan lembar "Info" (aplikasi, dibuat pada dan oleh siapa, periode data, zona waktu, catatan, daftar
lembar beserta jumlah baris). Lembar Info di urutan terakhir pada berkas tunggal (data tetap lembar pertama) dan di
urutan pertama pada "semua data". Nama berkas seragam `tractivity-<jenis>_<dari>_<sampai>.xlsx`. CSV tetap murni data
(UTF-8 dengan BOM). Cetak dari layar memakai kepala cetak yang sama (D112).

**D120. Kecepatan.** Yang dilakukan: huruf lokal dengan preload dan cache setahun, digit dipotong, grafik dimuat malas
dan tidak dimuat sama sekali bila belum ada data, kerangka berbentuk isi (tanpa pergeseran), panel Langkah awal dari
server, tabel dipagi 20 baris. Yang tidak: cache "basi lalu segarkan" untuk data dasbor (perlu kunci permintaan yang
jelas di `useAsync`; ditunda sampai ada keluhan nyata). Anggaran JavaScript halaman Hari Ini BA tetap 230.069 B (D94);
angka dan perbandingan ada di `docs/REPORT_REVISI_3.md`.

**D121. Pemasangan satu skrip.** `docker/ops/install.sh` membawa server Ubuntu kosong sampai aplikasi hidup di balik HTTPS
(sistem, NTP, Docker, firewall, fail2ban, `.env` dengan rahasia acak, build, start, data nyata opsional) dan
`docker/ops/doctor.sh` memeriksa keadaan dan keamanannya tanpa mengubah apa pun. Alasan: pemilik ingin pemasangan tidak
rumit; hanya Docker yang dipasang di server. Aplikasi sengaja tetap bisa dibuka tanpa VPN (BA bekerja di toko); OpenVPN
hanya untuk admin (SSH), dan SSH bisa dibatasi ke subnet VPN (`--ssh-from`). Domain bawaan `tractivity.regenesis.co.id`;
jalurnya Caddy (IP publik) atau Cloudflare Tunnel (CGNAT, domain harus di Cloudflare). Belum diuji di Ubuntu sungguhan
(hanya `bash -n`). Panduan: `docs/DEPLOY_CEPAT.md`.

**D122. Karakter NUL ditolak di semua rute.** Schemathesis menemukan `POST /auth/login` yang menjawab 500 bila nama
pengguna memuat NUL (PostgreSQL tidak menyimpannya). `route()` kini menolak NUL di isi dan query sebagai 400
`VALIDATION_FAILED` sebelum skema berjalan (`containsNul` di `server/http/body.ts`), jadi satu pemeriksaan menutup semua
isian teks. Alasan: tidak boleh ada 500 di rute yang bisa dipanggil siapa saja.

**D123. Server bersama: menumpang di Traefik yang sudah ada.** Server on premise perusahaan sudah menjalankan stack
vendor (Traefik v3.6 yang memegang port 80 dan 443, jaringan `app_e2e`, Docker lewat snap), dan aplikasi vendor tidak
boleh terganggu (disetujui Manager dan BoD). Untuk pilot, Tractivity menumpang: `docker/compose.traefik.yml`, dipilih lewat
`COMPOSE_EXTRA_FILE` di `.env`, menggabungkan hanya kontainer `app` ke `app_e2e` (alias `tractivity-web`, label Traefik
berawalan `tractivity`); database, cadangan dan alat tetap di jaringan privat tumpukan ini. Tanpa profil Caddy atau
tunnel. `TRUSTED_PROXY=caddy` karena Traefik menulis ulang `X-Forwarded-For` (dibuktikan lewat log audit setelah login
salah). Skrip ops memakai `docker/ops/lib.sh` agar berkas tambahan itu ikut. Risiko: Traefik tunggal dan terdefinisi di
tumpukan vendor. Jalan keluar yang alamatnya tetap sama (PWA di tablet tidak terpengaruh): Traefik dikelola ITBS sebagai
tumpukan terpisah, atau IP publik kedua dengan Caddy sendiri. Cara mengubah: kosongkan `COMPOSE_EXTRA_FILE`, isi
`COMPOSE_PROFILES=caddy` dan arahkan DNS.

**D124. Docker snap menolak `no-new-privileges`.** Di server pilot, Docker terpasang lewat snap dan profil AppArmor-nya
(`snap.docker.dockerd`) tidak boleh beralih ke `docker-default` bila `no-new-privileges` aktif, sehingga kontainer
`app` gagal start dengan `exec /sbin/docker-init: operation not permitted` (dibuktikan dengan uji `docker run` satu per
satu: `--init` dan `--cap-drop ALL` lolos, hanya `no-new-privileges` yang gagal; log AppArmor `info="no new privs"`).
Atas persetujuan pemilik, hanya di `docker/compose.traefik.yml` opsi itu dibuang (`security_opt: !reset []`);
`compose.yml` tidak berubah, jadi pemasangan Docker biasa tetap memakainya. Pengaman lain tetap: pengguna bukan root,
semua capability dibuang, batas memori, CPU dan proses, serta AppArmor `docker-default`. Tindak lanjut yang harus
dikerjakan setelah pilot berjalan: hapus bit setuid dari semua berkas di image runner (`chmod a-s`, di `Dockerfile`)
agar perlindungan yang setara kembali tanpa bergantung pada opsi Docker. Cara membalikkan: pasang Docker Engine dari
apt (bukan snap) lalu hapus baris `security_opt` itu.

## Revisi 4 (D125 sampai D136)

Permintaan tambahan Manager sebelum pilot: peran Superadmin, stok realtime per toko, scorecard toko, klasifikasi toko,
shift kerja, dua pertanyaan Data Traffic, penyempurnaan tampilan, serta penataan repositori. Permintaan pemilik ada di
`docs/SPEC.md` (Lampiran A).

**D125. Peran Superadmin, himpunan super dari Manager.** `SUPERADMIN` dapat melakukan semua yang dapat dilakukan
`MANAGER` dan ditambah halaman Sistem (kondisi aplikasi dan basis data, sesi, kunci akun, percobaan masuk, data uji) serta
mengatur kata sandi akun mana pun (`POST /users/{id}/set-password`: kata sandi pilihan, wajib diganti saat masuk,
semua sesi dan perangkat tepercaya akun itu dicabut, tidak pernah ditulis ke log audit). Implementasi: satu fungsi
`isManagerRole`, konstanta `MANAGER_ONLY` dan `STAFF` yang memuat `SUPERADMIN`, dan `requireUser(['MANAGER'])` otomatis
menerima Superadmin, jadi tak satu rute Manager pun perlu diubah satu per satu (tes registri memastikan setiap rute
Manager memuat Superadmin dan rute `/system/*` hanya Superadmin). Manager tidak melihat akun Superadmin dan tidak dapat
mengubahnya; Superadmin tidak dapat menonaktifkan atau menurunkan dirinya sendiri; Superadmin aktif terakhir
dilindungi. 2FA wajib seperti Manager dan SPV. Alasan: satu peran administrator yang memegang kendali tanpa membuka
celah bagi Manager. Pembuatan: `pnpm pilot:update` (akun `superadmin`, atau `--promote <username>` untuk menaikkan akun
yang ada). Penghapusan data contoh tetap lewat server (`pnpm purge:dummy`) karena peran aplikasi sengaja tidak boleh
menghapus.

**D126. Stok realtime adalah perkiraan; saran pemindahan hanya petunjuk.** Halaman `Stok realtime` menampilkan stok
tiap toko per produk = hitungan terbaru toko itu (stok awal atau akhir BA, atau hitungan SPV, mana yang lebih baru)
dikurangi unit terjual sesudahnya (penjualan tidak dibatalkan), dalam jendela 60 hari. Status `Habis` (0), `Menipis` (di
bawah atau sama dengan batas pengaturan `low_stock_units`), `Aman`. Pengiriman barang dan pemindahan stok tidak tercatat
di mana pun, jadi hitungan berikutnya mengoreksi angka; halaman menyebutnya terang-terangan. Saran pemindahan
(`suggestTransfers`, murni dan diuji): toko pemberi menyisakan yang lebih besar antara dua kali batas menipis dan
penjualan produk itu selama 14 hari; toko penerima yang habis atau menipis dilayani dari yang paling kosong, dari pemberi
dengan kelebihan terbesar. Ini sedikit melonggarkan "bukan pengelolaan stok": tetap hanya pembacaan, tidak ada stok yang
diubah, dipesan, atau dicadangkan. Cara mengubah: aturan di `src/domain/stock-transfer.ts`, jendela di
`services/store-stock.ts`.

**D127. Scorecard toko: pertanyaan dapat diatur, catatan tidak pernah berubah.** Formulir pemilik disimpan sebagai
daftar pertanyaan (`scorecard_fields`: ya/tidak, teks, angka, foto, tabel pilihan per baris) yang dibuat otomatis saat
pertama dipakai dan dapat diubah Manager (tambah, ubah, matikan; jenis tidak berubah setelah dibuat). Tiap kunjungan
menyimpan jawaban dan salinan pertanyaan saat itu (`fields_snapshot`), jadi mengubah formulir tidak mengubah catatan
lama; catatan hanya-tambah (hak akses dan pemicu, seperti penjualan). Skor = jumlah "Ya" dibagi pertanyaan ya/tidak yang
dijawab. Foto disimpan sebagai `bytea` di basis data (satu cadangan memuat semuanya; sekitar 13 pengguna), dikenali dari
byte awal (JPEG, PNG, WebP; HTML yang diberi nama .jpg ditolak), maksimal 10 MB per foto, 12 foto dan 60 MB per formulir,
diperkecil di peramban sebelum dikirim, dan disajikan hanya kepada staf yang masuk dengan `nosniff` dan CSP `sandbox`.
Pengiriman multipart lewat rute mentah agar batas ukuran dan laju tetap berlaku. Pilihan penjualan kompetitor:
`<10 jt`, `10-15 jt`, `15-25 jt`, `25-40 jt`, `>40 jt`. Daftar pemilik melompati 10-15 jt; rentang itu **ditambahkan**
agar tidak ada celah (mudah dibuang di editor). "CETHAPIL" ditulis `CETAPHIL` dan ERHA yang disebut dua kali dipakai
sekali; keduanya dapat diubah Manager. Pengisi: SPV, Manager, dan Superadmin; BA tidak.

**D128. Klasifikasi toko: alat penyusun, bukan angka tetap.** Manager membuat sendiri variabel pengukuran (diketik:
angka, teks, pilihan, ya/tidak; atau diukur sistem: rata-rata pengunjung per hari dari Data Traffic BA, rata-rata unit per
hari, skor scorecard terakhir, jawaban satu pertanyaan scorecard terakhir), kelas (kode, nama, peringkat, satu kelas
bawaan), dan aturan per kelas (semua atau salah satu syarat; perbandingan `lebih dari`, `minimal`, `kurang dari`,
`maksimal`, `sama dengan`, `tidak sama dengan`, `salah satu dari`, `memuat`). Toko masuk kelas tertinggi yang salah satu
aturannya cocok, selain itu kelas bawaan. Nilai yang belum ada membuat syarat "tidak diketahui" dan aturan tidak cocok:
toko tidak pernah dimasukkan ke kelas atas dengan tebakan. Kelas dihitung setiap kali halaman dibuka dari data terbaru
(tidak disimpan, jadi tidak pernah menyimpang), dan tombol "Mengapa" menunjukkan tiap aturan dan tiap syarat beserta nilai
yang dilihat. Bawaan: kelas S, A, B, C (C bawaan) tanpa aturan; contoh pemilik (Mall Ciputra, 250 per hari, 100 juta per
hari) dibuat Manager sendiri. Nilai manual disimpan sebagai riwayat hanya-tambah.

**D129. Shift kerja dipilih BA saat membuka hari.** `Pagi (08.00 - 17.00)`, `Middle (11.00 - 20.00)`, `Siang (14.00 -
22.00)`. Layar wajib memilih; API menerimanya opsional (permintaan lama di antrean offline tetap berjalan). Disimpan di
`shifts.work_shift` (cek: tiga nilai atau kosong), tampil di Hari Ini, riwayat, daftar hari kerja dasbor, aktivitas, dan
ekspor (Hari kerja, Stok harian BA). Jamnya informasi, bukan aturan: server tidak menolak BA yang bekerja di luar jam itu.
Hari yang dibuka sebelum Revisi 4 tampil tanpa shift.

**D130. Dua pertanyaan Data Traffic bebas isi.** `Sudah berapa lama stok kosong (jika ada)` dan `Aktivitas kompetitor
(LRP, Bioderma, Cetaphil, dll): promo, GWP, dll`: teks bebas maksimal 500 karakter, ikut tiap versi Data Traffic (riwayat
versi tetap utuh), tampil di rincian dasbor dan ekspor Data traffic. Antrean offline membawanya.

**D131. Tipografi, wordmark, gulir.** Poppins (500, 600, 700) untuk judul, label, dan kontrol; Quicksand untuk teks
berjalan; angka tabular tetap dari Montserrat (hanya sepuluh digit). Fredoka dihapus (berkas dan prapemuatan). Semua
tetap disajikan dari `public/fonts` (tanpa CDN). Nama "Tractivity" dan tanda burung api berwarna `#17a57f` di kedua
tema (token `--brand-wordmark`; logo dikecualikan dari aturan kontras, teks hijau lain tetap memakai `--primary-text`).
Gulir halus (`scroll-behavior: smooth`, dimatikan bagi yang meminta gerak berkurang), bilah gulir hijau di semua kotak
gulir, `scrollbar-gutter: stable` agar halaman tidak melompat ke samping saat dialog mengunci gulir, tombol kembali ke atas
yang halus, dan jam, hari, serta tanggal WIB di sebelah kanan nama pengguna di sidebar (jam perangkat, hanya untuk
dilihat; server tetap menentukan tanggal bisnis). Tema awal tetap terang (D95): `<meta name="color-scheme">` kini ikut
tema supaya peramban yang menggelapkan halaman sendiri tidak mengubah tema terang. Pilihan tema yang sudah tersimpan di
peramban (kuki `theme`) tetap dihormati.

**D132. Halaman gangguan menyediakan tautan ke administrator.** Halaman galat, gangguan layanan, pemeliharaan, offline,
dan kotak galat di dalam layar memuat "Hubungi administrator sistem" yang membuka `https://wa.me/6285708429518` di tab
baru (`ADMIN_CONTACT` di `src/lib/brand.ts`, satu-satunya tempat), dengan sapaan singkat yang sudah terisi dan tanpa data
pengguna atau halaman. Tidak ada pelacakan.

**D133. Kestabilan tampilan dan pembatasan permintaan.** Menu aksi baris (titik tiga) tidak lagi modal: menu modal
mengunci gulir halaman sehingga bilah gulir hilang dan tabel bergeser selebar bilah itu (baris terlihat "bergetar").
Kotak pencarian (Pengguna, Stok realtime) memakai `useDebouncedValue` 300 ms: satu permintaan setelah berhenti mengetik,
bukan satu per tombol. Tes `revision-4.spec.ts` mengukur posisi baris dan pergeseran tata letak saat menu dibuka.

**D134. Skrip pembaruan data pilot.** `pnpm pilot:update` (cek dulu tanpa `--apply`) mengganti nama SPV placeholder
"John Doe" menjadi "Sigit Purnomo" (login `sigit.purnomo`, kata sandi dan 2FA tetap), menambah BA "Sekti" tanpa wilayah (BA
melihat "Wilayah belum diatur" sampai Manager memilihkan), Manager "Dominico Adityo", akun Superadmin, dan tiga akun uji
(`manager.admin`, `spv.admin`, `ba.admin`) dengan wilayah `UJI SISTEM` dan tiga toko uji, **semuanya bertanda data
contoh** sehingga `pnpm purge:dummy` menghapusnya bersama catatannya sebelum dipakai sungguhan. `pnpm seed:qa` menambah
enam hari kerja BA Admin, penjualan, Data Traffic, dua kunjungan stok SPV Admin, dan tiga scorecard lewat layanan yang
sama dengan aplikasi (Toko A hampir habis, Toko B berlimpah dan lambat, Toko C di antaranya, sehingga saran pemindahan
muncul). Keduanya idempoten.

**D135. Audit sistem, fungsi, dan keamanan Revisi 4.** Lihat `docs/REPORT_REVISI_4.md` bagian Audit. Ringkas: semua
penulisan sudah berparameter; tes baru mengirim sepuluh muatan SQL dan teks berbahaya ke semua kotak cari, filter, dan
isian tersimpan dan membuktikan tidak ada 500, tidak ada kebocoran, tabel utuh, dan karakter pengganti LIKE dinetralkan;
rute unggah memeriksa isi berkas, bukan nama; semua rute baru ada di matriks otorisasi.

**D136. Standar repositori.** `.gitignore` disusun ulang menurut kelompok dan kini menutup berkas Excel, PDF, Word,
cadangan, kunci, log, keluaran tes, dan hasil mentah pemindai; berkas berat yang sebelumnya terlacak dilepas dari indeks
(tetap ada di disk). Ditambah: `README.md` baru, `docs/README.md` (indeks), `CONTRIBUTING.md`, `SECURITY.md`,
`CHANGELOG.md`, CI GitHub (lint, tipe, tes unit, audit paket, build, tes integrasi, uji ujung ke ujung, pemindaian
rahasia), Dependabot, templat PR, dan skrip `pnpm quality` serta `pnpm format:check`. Riwayat Git lama masih memuat
berkas yang kini diabaikan; untuk repositori baru di GitHub gunakan riwayat bersih (lihat laporan Revisi 4).

## Revisi 5 (D137 sampai D141)

Koreksi tampilan dari peninjauan pemilik dan alat kerja SPV yang disetujui. Menu **Stok toko** (input hitungan SPV) dan
**Stok realtime** (tampilan perkiraan) tetap dipisah atas keputusan pemilik; keduanya saling menautkan lewat Kunjungan toko.

**D137. Dua seed data.** `pnpm seed:pilot` (seed 1, pilot dan QA): menjalankan `pilot:update` lalu `seed:qa`; semua bahan
uji bertanda data contoh. `pnpm seed:production` (seed 2, naik ke produksi): memeriksa dulu (tanpa `--apply`), lalu menghapus
semua baris data contoh, memastikan data dasar ada (31 SKU, pertanyaan scorecard, kelas dan variabel klasifikasi), dan
memeriksa bahwa ada Manager dan Superadmin aktif serta tidak ada baris contoh tersisa. Hanya data nyata yang tertinggal.
Memakai peran pemilik skema (peran aplikasi tidak boleh menghapus).

**D138. Aktivitas kompetitor sebagai pilihan.** Selain teks bebas (D130), BA mengetuk pilihan merek (LRP, Bioderma, Cetaphil,
Labore, ERHA, lainnya) dan jenis (promo, GWP, diskon, display baru, tenaga promosi). Disimpan sebagai tag `MEREK:JENIS`
(`traffic_reports.competitor_tags`), ikut tiap versi, tampil di rincian dasbor dan ekspor, sehingga dapat dihitung per bulan.

**D139. Pengiriman dan pemindahan stok.** SPV, Manager, dan Superadmin mencatat pengiriman masuk (dari Guardian) dan
pemindahan antar toko (`stock_movements`, hanya-tambah, satu baris per produk, idempoten, diaudit). Tidak ada harga, pesanan,
atau persetujuan. Stok realtime menambah dan mengurangi unit itu sesudah hitungan terakhir toko, sehingga angka tidak terus
meleset. Ini melonggarkan batas "bukan pengelolaan stok" satu langkah lagi (dicatat dan disetujui pemilik). Saran pemindahan
punya tombol "Catat pemindahan ini" yang mengisi formulir.

**D140. Kunjungan toko dan peringatan.** Halaman `Kunjungan toko` mendaftar tiap toko dengan hitungan stok SPV terakhir,
scorecard terakhir, dan tiga peringatan: ada produk habis, stok tidak dihitung 14 hari, tidak dinilai 30 hari. Urutan: paling
banyak peringatan, lalu kelas tertinggi. Peringatan hanya tampil di aplikasi; belum ada pengiriman WhatsApp atau surel
otomatis (butuh layanan luar atau nomor pengirim, melanggar aturan tanpa layanan pihak ketiga kecuali diputuskan lain).
Panel Tren di Scorecard menampilkan rata-rata skor per bulan menurut filter wilayah dan outlet.

**D141. Ekspor baru dan unduh cadangan.** Ekspor Scorecard (satu kolom per pertanyaan), Pengiriman dan pemindahan, Stok
realtime, dan Klasifikasi (dua terakhir selalu lengkap). Superadmin dapat mengunduh berkas cadangan dari halaman Sistem
(`/system/backups/{name}`: nama dibatasi huruf, angka, titik, strip, ekstensi cadangan; maksimal 200 MB; tercatat di log audit
dengan nama dan ukuran). Compose memasang folder cadangan ke aplikasi sebagai baca-saja. Mode pemeliharaan dari layar **belum**
dibuat: ia harus dibaca sebelum basis data (proxy), jadi tetap lewat `MAINTENANCE=on` di server.

**Koreksi tampilan (tanpa nomor keputusan).** Sel tabel yang berisi `display: grid` bertanda nowrap kini `w-max` supaya kolom
tidak saling menimpa; tabel di dalam pembungkus punya gulir vertikal sendiri (maks. 70 persen tinggi layar) dengan kepala tabel
yang menempel; nomor urut pertanyaan scorecard berupa 1, 2, 3 (nomor tersimpan dihitung dari posisi); pilihan bagian memakai
dropdown aplikasi, bukan daftar bawaan peramban yang hitam; tanda pada radio dan kotak centang putih di atas hijau merek; kartu
"Transaksi Uriage dari catatan penjualanmu" menjadi kartu pertama di layar Traffic BA.

## Revisi 6 (D142 sampai D145)

Wawasan untuk SPV, Manager, dan Superadmin, dan responsivitas di semua antarmuka. Atas permintaan pemilik: peringatan tetap
hanya di aplikasi (tanpa surel atau WhatsApp), mode pemeliharaan tetap lewat server (`MAINTENANCE=on`).

**D142. Halaman Wawasan.** `/dasbor/wawasan` (SPV, Manager, Superadmin; semua baca-saja) dan `GET /api/v1/insights`
(`wilayah`, `bulan` 3 sampai 24). Isinya: tren skor scorecard per bulan (garis tebal untuk semua toko, garis putus-putus untuk satu
wilayah pembanding yang dipilih), skor terakhir per wilayah, pertanyaan dengan persen Ya terendah, toko menurut skor terakhir
dengan selisih terhadap scorecard sebelumnya, aktivitas kompetitor menurut merek, jenis, dan bulan, corong traffic (persen
didekati dan persen melihat tanpa membeli), dan kesehatan kunjungan (jumlah toko aman, habis, belum dihitung, belum dinilai).
Semua dihitung dari catatan yang sudah ada; tidak ada tabel baru dan tidak ada tulisan ke basis data. Pengelompokan dilakukan
di kode (sekitar 70 toko), dari satu kueri per sumber. Cara mengubah: `src/server/services/insights.ts`.

**D143. Tren scorecard di Ringkasan.** Panel garis skor enam bulan terakhir di kolom kanan Ringkasan, dengan tautan ke Wawasan.
Grafik garis (`score-chart.tsx`) dimuat malas seperti grafik lain; sumbu 0 sampai 100 persen, bulan tanpa scorecard memberi
celah (bukan nol), dan ada tabel tersembunyi untuk pembaca layar. Dua garis dibedakan oleh gaya (tebal dan putus-putus), bukan
hanya warna.

**D144. Responsivitas semua peran.** Pemeriksa tabrakan (`fit.spec.ts`) kini berjalan di 12 ukuran (ponsel 320, 360, 390, 412;
tablet kecil 600; tablet 768, 800, 1024, 1280; laptop 1366, 1440; desktop 1920), untuk BA, Manager, SPV, dan Superadmin
(halaman Sistem). `responsive.spec.ts` memeriksa dialog (pengiriman atau pemindahan, pertanyaan scorecard) muat di layar dan
tombol Simpan terjangkau, serta ukuran sasaran sentuh di ponsel (BA 48 px, dasbor 44 px). Temuan yang diperbaiki: angka kartu
ringkasan meluap di kartu sempit (kini `text-2xl` di ponsel dan membungkus bila perlu; kisi kartu di Wawasan menyesuaikan
lebar), tab 39 px menjadi 44 px, tombol segmen kecil dan tombol halaman 40 px menjadi 44 px, tag kompetitor BA 44 px menjadi
48 px.

**D145. Ringkasan bulanan satu halaman: belum dibuat.** Itu laporan cetak satu lembar per wilayah atau toko untuk rapat dengan
Guardian atau manajemen (capaian KPI, skor scorecard, traffic, kesehatan stok) supaya tidak perlu menggabungkan beberapa
ekspor. Halaman Wawasan sudah memuat bahan-bahannya; mengubahnya menjadi lembar cetak tinggal bergantung pada kebutuhan
rapat, jadi dibuat bila pemilik meminta.

## Revisi 7 (D146 sampai D148)

Tema yang tidak bisa digelapkan peramban, notifikasi dorong, dan pemolesan. Atas permintaan pemilik tanggal 16 November 2026.

**D146. Tema terang menolak "gelapkan konten web".** Chrome, Edge, Opera, dan Samsung Internet punya mode yang menggelapkan halaman
web sendiri ("Auto Dark Mode for Web Contents", "Gelapkan konten web", Mode malam). Aplikasi ini sudah menyatakan
`color-scheme: light`, tetapi itu hanya berarti "mendukung terang", dan peramban tetap menggelapkannya. Yang menolak adalah
`only light`. Kini halaman bertema terang mengirim `<meta name="color-scheme" content="only light">` dan `color-scheme: only light`
di CSS, halaman bertema gelap mengirim `dark` (sehingga tidak digelapkan dua kali), dan ada `<meta name="darkreader-lock">` untuk
ekstensi Dark Reader. Halaman galat akar (`global-error.tsx`) memuat deklarasi yang sama. Dibuktikan dengan tes
`tests/e2e/forced-dark.spec.ts` yang menyalakan mode gelap paksa Chromium (`--blink-settings=forceDarkModeEnabled=true`; flag
`WebContentsForceDark` saja tidak berpengaruh pada Chromium uji): sebelum perbaikan warna latar bergeser dari 232,241,237 ke
sekitar 35,41,39 dan tes gagal (selisih terang 199), sesudahnya sama. Samsung Internet dan Chrome Android sungguhan masuk lembar QA.
Cara mengubah: `src/app/layout.tsx`, `src/styles/tokens.css`.

**D147. Notifikasi dorong (push).** Sebelumnya "push" ada dalam daftar yang tidak dibuat. Pemilik kini memintanya, jadi itu
pengecualian yang disetujui (daftar larangan di `CLAUDE.md` diperbarui). Aturannya:
- Web Push standar dengan kunci VAPID (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, opsional `VAPID_SUBJECT`; tanpa subject dipakai
  `APP_URL` bila https, bila tidak alamat pengganti). Tanpa kunci, fitur mati dan kartu Akun berkata belum disiapkan. Pustaka
  `web-push` 4 (tanpa skrip pemasangan). Pesan melewati layanan dorong milik pembuat peramban; aplikasi tidak memakai layanan pihak
  ketiga lain.
- Pengguna menyetujui sendiri: izin peramban hanya diminta setelah mengetuk "Aktifkan" (ajakan di layar awal, atau kartu di Akun).
  "Nanti saja" diingat seminggu. Kartu Akun punya saklar tiap jenis dan tombol uji.
- Data baru: `push_subscriptions` (alamat dan dua kunci yang diberikan peramban, dihapus saat dimatikan, saat peramban menjawab
  404 atau 410, atau setelah 5 kegagalan berturut-turut), `notification_prefs` (jenis yang dimatikan), `notification_log` (satu
  baris per keputusan kirim, supaya tidak pernah terkirim dua kali). Alamat langganan tidak ditulis ke log audit; langganan,
  pencabutan, dan perubahan saklar diaudit tanpa alamat. Ini satu-satunya pengenal perangkat yang disimpan, dan hanya atas
  persetujuan pengguna.
- Jenis dan aturan waktu (semua dalam WIB, tugas server berjalan tiap menit, `NOTIFY_JOB=off` mematikan):
  BA, pengingat mulai kerja pada 10 menit sebelum jam shift (shift yang terakhir dipakai, awalnya Pagi) bila belum membuka hari,
  tidak ditandai libur, dan hari dalam pekan itu memang pernah dikerjakan dalam empat pekan terakhir; pengingat tutup hari
  dalam 30 menit setelah shift berakhir bila hari masih terbuka. SPV, Manager, Superadmin: BA belum mulai (30 menit sampai dua
  jam setelah jam shift), temuan baru di Perlu dilihat (kumpulan, hanya yang berumur kurang dari sehari), scorecard di bawah
  50 persen. Yang dimaksud "data atau permintaan masuk" untuk Manager dipetakan ke tiga jenis ini, karena aplikasi sengaja tidak punya
  alur permintaan atau persetujuan.
- Kejadian dari data contoh hanya dikirim ke akun contoh, sehingga Manager asli tidak dibangunkan oleh BA uji; kejadian data nyata
  dikirim ke semua staf.
- Penerima berganti di tablet bersama: saat keluar, tablet melepas langganan penggunanya; saat pengguna lain masuk dan membuka layar
  awal, langganan itu dipindah kepadanya.
- Klik notifikasi hanya membuka halaman aplikasi ini, apa pun alamat di dalam pesan (`src/lib/push-message.ts`, diuji).
- iPhone dan iPad hanya mendukung push setelah aplikasi ditambahkan ke Layar Utama; kartu Akun menjelaskannya.
- Penyebaran: `install.sh` membuat kunci dengan openssl; instalasi lama memakai `docker/ops/push-keys.sh --apply`; `doctor.sh`
  memperingatkan bila kunci kosong; `pnpm push:keys` membuatnya di komputer pengembang.
Batas yang diakui: tampilan notifikasi sungguhan di perangkat tidak bisa diuji otomatis di sini (Chromium uji tanpa kepala
tidak memberi izin notifikasi); logika waktu, pengiriman, penghapusan langganan, saklar, dan kartu diuji, dan pengujian di perangkat
nyata ada di lembar QA (area R7).

**D148. Pemolesan.** `pnpm lint` bersih lagi (satu aturan `indexOf` dan `console` di skrip kunci); `exceljs` dipaksa memakai
`uuid` 14 lewat `overrides` (menutup peringatan `pnpm audit`; ekspor Excel diuji tulis dan baca); dua peringatan `glob` dan
`minimatch` pada alat build Serwist diterima (hanya saat build, masukan milik sendiri). Tes tugas panjang tema ternyata hanya
goyah karena beban bersama (lulus 3 dari 3 di mesin tenang); tes warna radio kini menunggu transisi selesai.

## Revision 8 (launch)

Decisions D149 onward are written in English (revision 8 prompt, hard rule 1); earlier entries stay in Indonesian.

**D149. Naming layer: our name for display, the Guardian name for matching.** `outlets` and `products` keep `name` as OUR
(Regenesis) name and gain `guardian_name` (not null, unique ignoring case). Every screen, form, notification and export a
Regenesis user reads shows `name`. `guardian_name` is the key of everything matched with Guardian: the report import
(`loadCandidates` in `src/server/services/guardian.ts`), reconciliation and verification, the CSV imports of master data and
the `master:names` script. Migration `0008_revision_8_naming_layer`: add nullable, backfill `guardian_name = name`, then not
null and the unique index, so an installation that already holds production data keeps every row and every id. Until our name
is known the two are equal, and the Data master screens, a filter and `pnpm master:names` list the items that still lack a
Regenesis name ("lacks" is derived: `name` equals `guardian_name`, ignoring case, accents and blanks; there is no extra column
that could drift). Managers and Superadmins see both names (ours first, the Guardian name as a labelled second line); search
finds an item by either name; the DA product list (`catalogueItemDto`) carries our name only. Changing our name needs no reason.
Changing the Guardian name needs a reason (it is the reconciliation key) and is audited with that reason; only Manager and
Superadmin can do it (`MANAGER_ONLY`, which includes the Superadmin). CSV imports of Data master accept `nama` (ours) and
`nama_guardian`; the old header `name` is still accepted and means the Guardian name, so an old file can never rename anything by
accident; a file without our name leaves existing names alone and gives a new item its Guardian name. How to change: the
unique index on our name already existed; the unique index on `lower(guardian_name)` is `outlets_guardian_name_key` and
`products_guardian_name_key`.

`data/uriage_product_names.csv` (`guardian_name,regenesis_name`, 14 rows the owner confirmed) is the second product seed file.
`seedProducts` applies it only to products whose name still equals the Guardian name, so a name a Manager chose later survives
every re-run of `seed:production` or `pilot:init`. Spellings are the owner's, copied exactly ("Age aboslute serum 30ml",
"Baridederm cica cleansing gel"): they are listed as open items for the owner to correct in Data master if they are typos.

**D150. Terminology: BA becomes DA (Derma Advisor) for people, `BA` stays in code.** The user facing term for the field role is
**DA, short for Derma Advisor** (never Beauty Advisor, Dermo Advisor or Brand Ambassador). It is changed in every UI label,
heading, menu entry, button, empty state, validation and error message, push notification text, export header, the help and user
guide pages, OpenAPI descriptions, QA documents and prose comments. The internal identifiers do NOT change in this revision:
the role code `BA` (database enum, API payloads), table and column names such as `ba_id`, route paths such as `/ba/...`,
TypeScript names, permission keys, cookie and storage keys, and the offline queue schema. Renaming them would break live sessions,
the offline queue on tablets and API consumers for no benefit to the user. A rename of identifiers is a later and separate
migration. The term lives in one module, `src/lib/role-labels.ts` (`DA_TERM`, `ROLE_LABELS`, `ROLE_SHORT_LABELS`); the role
label shown in the account screens and the user list comes from it. Dictionary strings in `src/lib/i18n` name the role in prose
with the literal text "DA", because the dictionary is itself the one place for UI text; `pnpm check:rules` keeps that true:
rule `no-beauty-advisor` (the old names, outside comments) and rule `no-standalone-ba` (a string or JSX text in `src/lib/i18n`,
`src/components` or `src/app` that has the word BA next to other words, or `header|label|title|text: 'BA'`). An exact string
`'BA'` is the role code and is reviewed by hand. Intentionally left: the Guardian coverage sheet is called `COVERAGE BA` and its
column `NAMA BA` (owner files, matched by text); the audit `source` value `dermo-advisor` written by the history importer (a
stored identifier, not read by people); the Postgres trigger message "only a user with role BA"; historical documents
(`SPEC.md`, `DECISIONS.md` before D149, `REPORT_*`, `PROGRESS.md`) which record what was decided at the time. The built in
classification variable "Rata-rata pengunjung toko per hari (Data Traffic ...)" is stored in the database: its label is
refreshed in R6.

**D151. Two factor authentication removed.** The Manager and SPV asked for it and the owner decided it: for every role the
sign in is now a username and a password. The TOTP enrolment gate, the "activate 2FA" page, the recovery code and trusted device
screens, the code step of the sign in form, their API routes (`/auth/2fa/*`, `/auth/trusted-devices*`, `/users/{id}/reset-2fa`),
the services, `scripts/reset-2fa.ts` (removed, with `pnpm user:reset-2fa`), the `trusted_device_days` setting and the seal helper
for TOTP secrets are deleted. The database columns and tables (`users.totp_*`, `recovery_codes`, `trusted_devices`) are left
untouched on purpose, so the change can be reverted from git without a data migration; nothing reads or writes them.
**The trade off, stated plainly:** a stolen or guessed password now opens an account, where before it also needed the phone.
Compensating controls that stay or were tightened: argon2id hashing; the password policy (minimum length, common password
list, not the username); a forced password change at first sign in; the lock of a username after 5 failures in 15 minutes and
the lock of an address that fails across 10 usernames; one generic answer and equal timing whether or not the username exists; an
audit entry for every failed sign in, now also one `auth.login_streak` entry when a streak completes; sessions revoked on a
password change or reset; the new session limits (D153); optional fingerprint or face sign in (D152); CSRF and cookie
protections (HttpOnly, SameSite=Lax, Secure over https). The cookie keeps its name `tractivity_session`: the `__Host-`
prefix the prompt mentions is not in use in this code, and adding it would sign everybody out and break plain http development, so
it is a recommendation, not part of this revision.

**D152. Sign in with a fingerprint or face (passkeys).** Optional, through WebAuthn platform authenticators, with
`@simplewebauthn/server` 14.1.0 and `@simplewebauthn/browser` 14.0.0 (MIT, Node 22 or newer, no native code; the alternative is
hand written CBOR, COSE and signature checks, which is the riskier choice; see `docs/DEPENDENCIES.md`). Tables `passkeys` (public
key only, counter, device label, revoked_at; never deleted) and `webauthn_challenges` (one use, five minutes, kept in the database
so it works with more than one server process); migration `0009_revision_8_passkeys_username`. Registration is offered on the
Account page after a password sign in; the sign in page shows "Masuk dengan sidik jari atau wajah" only where the browser and the
device support it, with discoverable credentials and user verification required. The relying party id and the origin come from
`APP_URL`; when the request origin differs, or the address is not https (localhost is allowed), the server refuses with
`PASSKEY_UNAVAILABLE` and logs why. A password change by the person revokes nothing; a password reset by a Manager or Superadmin
revokes every passkey and session of that person; the Superadmin can revoke all passkeys of a user at any time (a lost phone);
every registration, use, failure and revocation is audited (never the key). A signature counter that was above zero and does not
grow is refused as a possible clone. Passkeys are tied to the user id, not to the username, so renaming a username keeps them.
Limits: they need a network (a sign in always asks the server), a person who changes phone registers again, iOS needs Safari or the
installed app and the screen lock set up, and synced passkeys (iCloud Keychain, Google Password Manager) can show up on more than
one device of the same person.

**D153. Session lifetime.** Root cause of the two QA failures: `SESSION_IDLE_MS` was 30 days, the cookie carried `Max-Age` of 30
days, and the expiry slid forward on every authenticated request, so neither 20 minutes of silence nor closing the browser could
end a session. Now: settings `session_idle_minutes` (default 20, 5 to 60) and `session_absolute_hours` (default 12, 1 to 72),
changeable by the Superadmin only (a Manager may save the form, changing one of these two is refused). The server ends a session
that is idle or too old even if the cookie is still sent, marks it revoked and audits `auth.session_expired` once. What counts as
activity: a page load, any request that is not a read, and `POST /auth/activity`, the heartbeat the idle guard sends (at most once a
minute, only after the person touched the screen). Reads (polls) and anything the page marks `x-tractivity-background: 1` (the sync of
the offline queue) never extend a session. The cookie is a session cookie (no Max-Age, no Expires). The browser side
(`IdleGuard`) warns two minutes before the end with a button to stay, signs out at the end and returns to `/login?alasan=idle` with a
message; it compares timestamps (shared between tabs through localStorage) so sleep and tab switches cannot miss the end, and it never
touches the offline queue, which stays on the device and is sent only after the same person signs in again.

**D154. Usernames.** The format widens to letters, digits and `. _ + -`, optionally followed by one `@` and a domain, 3 to 254
characters, stored lower case and trimmed (`src/domain/username.ts`), so an email address is a valid username and the owner will be able
to change usernames by hand later without a code change. The database check `users_username_format_chk` is widened in migration 0009
(existing names satisfy it). Sign in is case insensitive and trims blanks; an email stored in the `email` column is still accepted as a
fallback identifier, with the username taking priority when both match.

**D155. The DA app opens offline (an offline shell), an exception to "never cache authenticated pages".**
Root cause of the QA failure: `src/app/sw.ts` registered `NetworkOnly` for every document request with the fallback `/~offline`, so
a DA who was already signed in and lost the signal got the page "Kamu sedang offline" for every navigation, including the sale
form. The old tests `pwa.spec.ts` ("shows the offline page instead of serving stored pages") encoded exactly that behaviour, so they
are the reproduction. The data layer was already offline capable (the outbox in IndexedDB with `client_uuid` and `client_time`,
the last good answer of `/today` kept per person, the sync every 15 seconds and on reconnect); only the page documents were missing.

`CLAUDE.md` forbids caching authenticated pages in the service worker, and the prompt (R4) requires that the DA routes render from
cache. The conflict is resolved in the safer direction: what is kept is not an authenticated page but a **shell that is identical for
every person**. The six DA documents (`/ba`, `/ba/mulai`, `/ba/jual`, `/ba/traffic`, `/ba/selesai`, `/ba/riwayat`) no longer contain
anything about the signed in person: the layout no longer passes the user id and the Today screen no longer receives the name as a
prop; both come from `IdentityGate`, which asks `/api/v1/auth/me` after the page has loaded and keeps the answer in IndexedDB. The
service worker keeps those documents with a NetworkFirst strategy (a 4 second network timeout counts as no signal) in one cache,
`tractivity-ba-shell`, under four guards: an exact list of paths (`src/lib/offline/shell.ts`); only a plain 200 for the very path
asked, never a redirect (a signed out visitor must not store the sign in page under a DA address); the query string is ignored in
the key; and the cache is emptied on sign out and whenever a new service worker activates (a new build changes the files the cached
document points to). Never kept: API answers, `/ba/akun` (it shows the person), `/ba/bantuan`, `/ba/performa`, anything under
`/dasbor`. The page asks for the six routes itself after sign in (`OfflineWarmup`, at most every 6 hours) because a route the DA
never opened could not otherwise be opened offline. A shared tablet is safe: the identity is read from the device only when the server
cannot be reached or says the session is over, never while the server can answer, so a second DA who signs in is never taken for the
first one, and the sync only ever sends the items of the signed in person (`splitByOwner`); the items of the other person stay on the
device and the sync sheet says so ("menunggu pemilik akun"). `CLAUDE.md` now lists this one exception. The tests that encoded the old
rule were updated: `pwa.spec.ts` now checks that the account page is never kept and that the cache holds only build assets and the six
shell routes; `offline-shell.spec.ts` (new) checks the shell offline, two sales recorded offline that arrive once each with the times
the device wrote down, that the six documents contain nothing of the person, and that signing out empties the shell.
Limits: a DA who never opened the app online on a device cannot start it offline; a document kept from before an update is replaced at
the next online visit; the browser may drop a cache under storage pressure (the work queue lives in IndexedDB and is the more
durable of the two).

**D156. Next.js 16.4.6.** `next build` of 16.4.2 now stops with a security notice: `pnpm audit` reports two moderate advisories for
`next` 16.2 to 16.4.4 (information disclosure across root params through `use cache` and `unstable_cache`, and a cache leak across
root param values in nested `use cache` functions), fixed in 16.4.5. This application uses neither (`grep` finds no `use cache` or
`unstable_cache`), so it was not exposed, but the build refuses to continue and a fixed patch release exists, so `next` is pinned
to 16.4.6 (published 2026-11-09, older than the two week release age gate; same minor, so no API change). The two remaining
moderate advisories (`glob` and `minimatch` inside the Serwist build tool) are unchanged: they run only at build time on the
project's own files. If a pin is too new for the age gate, pin the previous release (`pnpm-workspace.yaml`).

**D157. The Guardian report import says what it looked for.** The generic `FILE_UNREADABLE` ("Berkas tidak bisa dibaca atau tidak ada baris
data") was raised for eleven different reasons, and also when the file was fine but none of its lines belonged to the chosen month. Now every
reason has its own text, a file with no usable line raises `GUARDIAN_NO_ROWS` with the month, the header line, the lines read, the months found
and the problem lines by reason, and a line whose date cannot be read is named and set aside. Wrong file types stay 415
(`FILE_TYPE_UNSUPPORTED`, now with a `reason`), unreadable content stays 422. The parser reads UTF-8, UTF-16 and Windows 1252 text, and a stray quote
no longer loses the file. The header names are in one place, `src/domain/guardian/aliases.ts`. A bad row never fails the whole file.

**D158. A store class can be set by hand, and the rules can read the store master data.** The class of a store is the manual class when one
is set (SPV, Manager, Superadmin), else the best class whose rule matches, else the default class. A manual class is a row in
`store_class_overrides` (one open row per store, closed with `cleared_at` and never deleted), always audited, and always shown next to the
computed class so nobody loses what the rules say. Reason: the owner needs to correct a store the numbers cannot describe, without editing
rules for one store. Four variables read the master data (name, Guardian name, city, region; source `OUTLET_ATTRIBUTE`) and cannot be
edited, because a typed copy of master data drifts. A rule change is looked at with a dry run before it is saved. The explanation is built
from values that are always reduced to text first and sits inside a render boundary, because a drawing fault must never take the page down.
How to change: remove the manual class lookup from `classifyStores` to ignore it everywhere at once; the attribute variables can be
switched off in the Variables tab.

**D159. A day off means no obligation and no alert; working on it is allowed and counts.** The reminder job, the "DA belum mulai" alert
to staff and the anomaly rules never fire for a DA with a day off and no work day (proved in `days-off.test.ts`). A DA who works on a
day off is never blocked: the work counts in full, and that day is no longer subtracted from a proportional target (otherwise the
target shrank for work that was done). Only the Manager and the Superadmin create days off; an SPV reads them. A day off that starts
before today is retroactive: reason of at least five characters, audited with `retroactive`, because it changes targets already running.
"Libur untuk semua DA" marks the active DA of the moment with one audit entry. The DA screen and the activity feed now show the day off.
How to change: the minimum reason length is `RETROACTIVE_REASON_MIN` in `src/server/services/kpi.ts`; to subtract worked days again, remove
`workedDates` in `src/domain/kpi/engine.ts`.

**D160. `browsing` now means "people who entered the derma skincare aisle", and history has it as not available.** The stored field keeps
its name. The imported history (1 to 22 November 2026) holds 0 there only because the old Dermo Advisor form did not ask the question. A
row with `browsing = 0` and a note that starts with "Data history" is read as not available (null) everywhere (`browsingOf`): the funnel,
the percentage (computed over the days that have the figure), the per day table, the exports and the insights. A real 0 from the DA app is
shown as 0. We did not rewrite the rows (append only table) and did not make the column nullable, so no migration. How to change: if the
importer should write a real null later, make the column nullable and drop the marker rule in `browsingOf`.

**D161. The SPV exports operational data, never customer contact data.** The SPV gets the export page and the whole workbook, limited
by role on the server. Manager only: customers, accounts, master data, KPIs, targets, audit log. The sales log for the SPV has no
customer columns (the SPV sees only that a customer was recorded elsewhere in the app). The audit entry of every download names the
person, the kind, the filters and whether personal data was in the file. How to change: add or remove a kind in
`MANAGER_ONLY_EXPORT_KINDS` (`src/domain/export-access.ts`); the server, the workbook and the page follow.

**D162. Push tells the truth about itself.** Push is "usable" only when the VAPID pair is complete, well formed and a real pair; otherwise
the status is OFF (no key) or BROKEN (wrong key) with a reason, shown on the account card and on the Superadmin system page, and the test
button names the exact answer of the push service. The server keeps no sender for wrong keys and hands out no public key. The job is the
`app` service itself (no extra service), so the three variables in compose are all it needs. How to change: the reasons live in
`src/server/push-keys.ts`; the texts in `src/lib/i18n/id-notify.ts`.

**D163. A table scrolls; it never squeezes and never breaks a word.** The shared table gives each column a width by kind (name, text,
short, number, actions), keeps the first column sticky at every width and scrolls inside its box. Free text wraps at word boundaries only
and very long text is cut to three lines with a "lihat selengkapnya". `overflow-wrap: anywhere` is not used on a narrow column. An automatic
check (`tests/e2e/tables.spec.ts`) fails on a split word, a cut off cell, a narrow first column or a very tall row. How to change: the widths
are `KIND_CLASS` and the short limit is `SHORT_LIMIT` in `src/components/dash/sortable-table.tsx`.

**D164. A username change is a Superadmin action on the same account.** The id, history and passkeys stay; sessions end; the old name stops
working at once and the new one is checked like any username (case insensitive, valid, not reserved, not taken). A reason is required
and audited with both names. How to change: the rule is `changeUsername` in `src/server/services/users.ts`.

**D165. Launch accounts are one idempotent command, and the owner is one account.** `launch:accounts` makes the target accounts through the
screens' own services, finds the SPV by role, adopts the owner's account instead of creating a second person, stops on any ambiguity (several SPV, a
taken login, a wrong role) before it changes anything, and switches the DA off or on only when told. The history importer resolves stores and products by our
name first and the Guardian name second. Desi's two fake-number rows are days off: the earlier decision to drop them is replaced. How to change: the target
names are `LAUNCH` in `src/server/services/launch-accounts.ts`.

**D166. A missing count is not a count of zero.** The anomaly rules compare an opening and a closing count; a product that lacks either is left out of the comparison instead of being read as
0, so a day or a visit that counted some of the 31 products cannot raise a flag by itself. Complete counts behave as before. The live stock pages already showed only counted products, and now say that
the others are "belum dihitung", not "Habis". The same rule as D160 (history aisle count): never present a missing value as a real zero. The KPI start is recommended at the go live date for daily and weekly
KPI and at 2026-12-01 for a monthly one, because a KPI measures a whole period and history would otherwise count in the first month. How to change: `addedStock` and `claimExceedsFinding` in `src/domain/anomaly/rules.ts`.

## Revision 9 (2026-11-30): store assignment, October history, Help, build hygiene

**D167. A DA works at stores assigned one by one, in any regions.** The owner reported that one DA covers many malls across several regions
(Bobi Sakadewo: eight stores in Jakarta Selatan, Jakarta Barat, Jakarta Pusat, Tangerang, Depok and Bekasi). Of the two options offered, the
second is built: a Manager, the Superadmin or an SPV ticks the stores of each DA in the "Atur toko kerja" dialog on the Pengguna page (table
`ba_outlets`, migration 0011, additive). The DA start screen offers exactly those stores, with their region; the server refuses any other
(`OUTLET_NOT_ALLOWED`). While a DA has no assigned store, the old rule still holds (every store of the main region), so nothing changes for a DA
until someone assigns stores; with neither, the DA cannot open a day (`NO_REGION`, now worded "toko kerja belum diatur"). The region of a DA
(`ba_regions`) stays as the main region used by reports and filters; it is no longer required when an account is made, and it is set from the
most frequent region of the stores when it is empty. Assigning or removing a store never moves a past work day. The coverage sheet of the owner
(`Database BA URIAGE AND STORE.xlsx`, sheet COVERAGE BA) loads with `pnpm assign:stores` (plan by default, `--apply` to write, stops when a DA or a
store is not found). Why not option one (many regions per DA): a region holds stores the DA never visits, so the list on the start screen would
be wrong and a typo store could be opened. How to change: `workplacesOf` and `setWorkplaces` in `src/server/services/workplaces.ts`.

**D168. The October sales report is history like the form history.** `REPORT PENJUALAN URIAGE by DA - GUARDIAN - Okt.xlsx` (sheet RAW) has one
line per DA, store, date and product. Each DA and date becomes one closed work day (10:00 to 22:00 Jakarta time) at the store of the line with
one sale holding the products of that day, written by the same tested importer as the form history (fixed ids, so a second run writes nothing;
a day that already exists for that DA is reported and left alone; the anomalies of these days are set to ABAIKAN). Nothing is invented: no
stock count, no traffic, no shift, no customer, so stock pages and stock anomalies ignore these days. Prices and sales value are ignored (no
money in the app). Only the chosen month is read: the November lines of the same file overlap the form history already imported and are not
read. "Sutrisno" in the report is the DA account `nino` (owner). Mapping files live in `data-history/prep/oktober` (never committed). One
line (Syafika Yahya, 15 October, "LIPPO MALL PLUIT", 1 unit) waits for the owner, because two Guardian stores could be meant. How to change:
`planSalesReport` in `src/domain/history/sales-report.ts`; the command is `pnpm history:sales`.

**D169. The build output never holds real data or secrets.** Next's file tracing copied the whole project into `.next/standalone` (the
folder the runner image copies) because the Superadmin system routes read a folder named by `BACKUP_DIR` and the migration journal under
`process.cwd()`, paths the tracer cannot resolve. The local output held the owner's Excel files, `secrets/` and `data-history/`; the server
image was protected only because those files were outside the build context, and `.dockerignore` matched `*.xlsx` in the top folder only.
Now `outputFileTracingExcludes` drops them, `.dockerignore` matches them in any folder, and `scripts/check-standalone.mjs` runs after every
`pnpm build` (also inside the Docker build) and fails if one returns. The one `.env` at the top of a local build is Next's own copy of the file
it loaded; the image never has one. How to change: the list in `next.config.ts` and the rules in `scripts/check-standalone.mjs`.

**D170. Help is a guide per feature, and it must stay true.** The Help page became one section per screen (DA: 8 sections; staff: 23,
filtered by role, so an SPV does not read the KPI or settings guide) with numbered steps, the meaning of every column, the formula behind
each number (for example Stok perkiraan = Dihitung - Terjual sejak itu + Masuk dan keluar sejak itu), worked examples, a table of contents
and a search box. Writing it against the code found three stale texts, fixed with it: the Stok realtime note said deliveries and transfers
were not counted (they are, since D139), the DA start screen still said "outlet di wilayah kamu", and the old help said the same as the
first. The content is plain data (`src/lib/i18n/id-help.ts`, `id-help-staff.ts`) rendered by `src/components/help/help-guide.tsx`. How
to change: edit the section of the screen that changed, in the same commit as the screen.

**D171. Versions are tags on main, and the repository is private.** The owner chose Semantic Versioning with annotated tags: `v0.1.0` (MVP) to
`v0.9.0` (Revision 8) on the last commit of each revision, and `v1.0.0` for Revision 9, the first production release, on a release commit that
only adds documents and sets `package.json` to 1.0.0 (the code is the one deployed on 30 November). `launch-production` was fast forwarded into
`main`. Each tag becomes a GitHub Release through `.github/workflows/release.yml` from `docs/releases/vX.Y.Z.md`, read from `main` because old
tags predate that folder. The owner kept the git history as it is: the Guardian price list and the QA sheet removed on 12 November stay in old
commits, so the repository must stay private (gitleaks found no secret in the 133 commits). The code is proprietary (`LICENSE`). The owner creates
the repository and pushes (`docs/GITHUB_SETUP.md`). How to change: the release steps are `docs/RELEASING.md`.

## Revision 10 (2026-12-10): event calendar, rupiah value, DA analysis

**D172. Nominal transaction value is quantity times the list price of the day.** The Manager sets targets in rupiah (Rp 20.000.000 a month per
DA). The owner chose automatic calculation: the October report of the business already computed SALES that way, and its prices, the Guardian
price list effective October 2026 and the 31 master prices are identical. DA type nothing extra; event discounts do not reduce the value. Every
list price a product has had is kept in `product_prices`, written by a database trigger on `products` (any path: screen, CSV, seed, script):
the first price counts from 2000-01-01 (so history has a value), a later change from that day. A sale is valued at the price of its business
date, so changing a price never rewrites past results; correcting a wrong price also does not (state it to the owner). New KPI metric
`nominal_transaksi`; target values above one million are allowed only for it. This ends the "no money anywhere" rule for values derived from the
list price only: there are still no prices entered on transactions, no discounts applied, no invoices. How to change: `priceOnSaleDay` in
`src/server/db/price.ts`, the metric in `src/domain/kpi/engine.ts`.

**D173. Event and promo calendar for analysis only.** The owner asked for it, which replaces the "promotions are not built" line of the spec for
this purpose. Events (`promo_events`, stores, per product discount percentages) change no price, sale, KPI or target. Staff add and change any
event; a DA sees and adds events only for the stores they work at and changes only their own (owner's choice). A discount event states a
percentage for every active product (0 for none), with bulk fill. Removing hides the event and is audited; nothing is deleted from the database
by the app. The DA app reaches the calendar from a top bar icon and a "today's events" card, because six tabs already fill the bottom bar of a
phone. The rule scanner allows the words promotion and discount only in the calendar's files. How to change: `src/domain/events.ts` (types and
rules), `src/server/services/events.ts` (permissions).

**D174. One DA analysis for the DA and for staff.** `/performance/analytics` (the signed in DA only) and `/analytics/da/{id}` (staff) return the
same figures from one service, shown by one component on the DA Performa screen and inside "Lihat rincian" on Capaian: totals, sales per day
(with event marks), best products and stores, events at those stores and the sales log, with period presets and an Excel download. A DA cannot
ask for another DA. How to change: `src/domain/da-analytics.ts` and `src/components/analytics/da-analytics.tsx`.

**D175. New downloads are new files.** Rupiah per sale line, monthly KPI results per DA, events and event discounts are four new export kinds
(open to the SPV; no customer data); the existing files keep their columns. How to change: `src/server/services/exports-events.ts`.

**D176. Shopee sales of Guardian Official Shop are on hold.** Shopee Open Platform gives order data of a shop only to an application that the
shop itself authorizes. The shop belongs to Guardian, so Regenesis cannot read it without Guardian's consent, and an authorization would show
Guardian's whole order data, not only Uriage. To discuss with the owner before any code: whether Guardian agrees, or whether Guardian sends a
Seller Centre export that is imported like the Guardian report.

**D177. The calendar is the page, and Capaian is a list (1.1.1).** The owner's correction of Revision 10. The calendar page is the month
itself (only the weeks the month touches): a date opens the add popup, a name opens the detail popup with change and remove. Where the
pointer is coarse (tablet, phone) a name is too small to hit, so a tap on a day with events lists them first. Capaian shows one DA per row as
a disclosure; the open row keeps its name and close button at the top while scrolling, and closes from the end of the panel or with Escape,
returning focus to the button that opened it. Reason: cards in columns jumped to full width when opened. How to change:
`src/components/events/event-calendar.tsx`, `BaRow` in `src/components/dash/attainment-screen.tsx`.

**D178. Weekly columns in the DA analysis (1.2.0).** The owner asked for drawings of one DA: best products, best stores and sales per week.
The rankings existed; the weekly columns are new, drawn with plain boxes because the DA app carries no chart library. Weeks are Monday to
Sunday, clipped to the period, a week without a sale stays visible, and a "3 bulan terakhir" preset gives them something to show. The day by
day list folds away above 14 days. How to change: `weeksOf` in `src/domain/da-analytics.ts`, `src/components/analytics/weekly-chart.tsx`.

**D179. Sales of days after the launch can be entered from a file, adding rows only (1.3.0).** The owner has sales of 1 to 9 December
that were never recorded in the app. `pnpm history:sales --late-entry` takes them with the tested history importer, on a live
database: every date must be on or after the launch and before today. It never updates or deletes. A DA and date without a work day gets
a closed day with one sale; a day the DA opened without any sale gets the sale; a day that already has any sale, voided ones too, is
left alone and reported with both amounts; a day where the DA or the store holds another work day is reported and skipped. No alert is
changed (the pre launch import closes alerts, which on a live server would touch real ones). A sale is never written to a demo account,
a demo store or an account that is not a DA, and demo accounts elsewhere do not block the run, so a live server is never told to purge
anything. The value shown is the list price of the day; the report compares it with the file and the difference is not written. How to
change: `src/server/services/history-import.ts`, `scripts/import-sales-report.ts`.

**D180. An imported sale line may keep the price of its file (1.4.0).** The owner's December file prices EAU THERMALE 50ML at
Rp122.000 on 17 units while the list price stays Rp120.000, and asked for the imported data at the file's price. A sale line has a new
optional `unit_price_idr`; when set it values the line instead of the list price of D172. Only `history:sales --file-prices` writes it
(SALES divided by QTY, line by line; a line without a whole rupiah price stops the import). No request can set it, the list price and
its history are untouched, and a Manager correction carries it to the replacement for the same product. A back dated list price was
rejected: it would also revalue the sales the DA recorded in the app on the same days. How to change: `src/server/db/price.ts`.
