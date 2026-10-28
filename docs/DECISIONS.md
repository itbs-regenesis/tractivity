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
