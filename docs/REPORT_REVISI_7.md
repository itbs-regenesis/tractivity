# Laporan Revisi 7: tema di peramban gelap, notifikasi dorong, pemolesan

Tanggal 16 November 2026. Keputusan D146 sampai D148 (`docs/DECISIONS.md`). Ditulis untuk pemilik aplikasi.

## 1. Kesimpulan

Tema terang kini tetap terang di peramban yang diatur menggelapkan halaman web, dan itu dibuktikan dengan tes yang menyalakan mode
tersebut. Notifikasi dorong sudah ada, atas izin pengguna, dengan pengingat untuk BA dan kabar penting untuk SPV, Manager, dan Superadmin.
Bagian pemolesan memperbaiki lint, satu peringatan `pnpm audit`, dan satu tes yang goyah. Satu hal tidak bisa saya buktikan di sini:
notifikasi yang benar-benar muncul di layar HP. Itu ada di lembar QA (area R7). Panduan perintah ada di `docs/PERINTAH.md`.

## 2. Tema terang dan peramban bertema gelap

**Penyebab.** Aplikasi sudah menyatakan `color-scheme: light`, tetapi nilai itu hanya berarti "halaman ini mendukung terang". Peramban
dengan mode "gelapkan konten web" (Chrome, Edge, Opera, Samsung Internet) tetap menggelapkannya. Hanya `only light` yang menolak.

**Perbaikan.** Halaman bertema terang kini mengirim `only light` di meta dan CSS. Halaman bertema gelap mengirim `dark`, sehingga tidak
digelapkan dua kali. Ada juga penanda untuk ekstensi Dark Reader, dan halaman galat akar memuat deklarasi yang sama.

**Bukti.** `tests/e2e/forced-dark.spec.ts` menyalakan mode gelap paksa Chromium dan membandingkan warna latar dengan tanpa mode itu.
Sebelum perbaikan, tema terang bergeser dari terang ke gelap (selisih 199 pada skala 255) dan tes gagal. Sesudahnya sama, untuk kedua tema.
Catatan: flag `WebContentsForceDark` saja tidak berpengaruh pada Chromium uji; yang bekerja adalah
`--blink-settings=forceDarkModeEnabled=true`.

**Belum terbukti.** Chrome Android dan Samsung Internet sungguhan. Chromium dan Chrome memakai mesin yang sama, jadi Chrome Android
semestinya berperilaku sama; Samsung Internet punya mode malam sendiri dan harus dicoba (QA R7, kasus pertama). Bila masih ada peramban yang
menggelapkan, catat nama dan versinya.

## 3. Notifikasi dorong

| Untuk | Jenis | Kapan |
|---|---|---|
| BA | Pengingat mulai kerja | 10 menit sebelum jam shift, bila belum membuka hari, bukan hari libur, dan bukan hari pekan yang biasanya libur |
| BA | Pengingat tutup hari | Dalam 30 menit setelah shift berakhir, bila hari masih terbuka |
| SPV, Manager, Superadmin | BA belum mulai kerja | 30 menit sampai 2 jam setelah jam shift BA itu |
| SPV, Manager, Superadmin | Perlu dilihat | Temuan baru (satu notifikasi per kumpulan) |
| SPV, Manager, Superadmin | Scorecard rendah | Skor di bawah 50 persen |

- **Izin.** Dialog izin peramban hanya muncul setelah pengguna mengetuk Aktifkan (ajakan di layar awal atau kartu di Akun). "Nanti saja"
  diingat seminggu. Setiap jenis punya saklar sendiri, dan ada tombol uji.
- **Satu pesan, satu kali.** Setiap keputusan kirim dicatat (`notification_log`), jadi mulai ulang server atau dua pengecekan berturut-turut
  tidak mengirim dua kali.
- **Data contoh.** Kejadian dari data contoh hanya dikirim ke akun contoh, supaya Manager asli tidak dibangunkan BA uji.
- **Tablet bersama.** Keluar melepas langganan pengguna di perangkat itu; pengguna berikutnya yang membuka layar awal mengambil alih.
- **Keamanan.** Ketukan notifikasi hanya membuka halaman aplikasi ini, apa pun isi pesan. Pesan hanya berisi pengingat dan penunjuk
  ke layar yang sudah ada, bukan data. Alamat langganan tidak ditulis ke log audit.
- **Penyebaran.** `install.sh` membuat kunci VAPID. Instalasi lama: `bash docker/ops/push-keys.sh --apply`. `doctor.sh` memperingatkan
  bila kunci kosong. Server butuh akses keluar ke internet agar pesan sampai ke layanan dorong Google, Mozilla, atau Apple.
- **"Data atau permintaan masuk" untuk Manager.** Aplikasi sengaja tidak punya alur permintaan atau persetujuan, jadi saya memetakannya ke
  tiga jenis di atas. Bila Anda punya kejadian lain yang ingin diberi notifikasi, itu tinggal menambah satu jenis.
- **iPhone dan iPad.** Hanya setelah aplikasi ditambahkan ke Layar Utama (iOS 16.4 atau lebih baru); kartu Akun menjelaskannya.

**Yang tidak bisa dibuktikan di sini.** Chromium uji tanpa kepala tidak pernah memberi izin notifikasi, jadi tampilan notifikasi di layar
tidak bisa saya uji otomatis. Yang diuji: logika waktu (11 tes unit), pengiriman, penghapusan langganan yang sudah mati, saklar,
aturan data contoh, pemindahan langganan antar pengguna (11 tes integrasi), kartu dan ajakan di peramban, dan pembacaan pesan beserta
penyaringan alamat (unit). Pengujian di perangkat nyata ada di lembar QA.

## 4. Pemolesan dan masalah yang saya temukan

| Temuan | Tindakan |
|---|---|
| `pnpm lint` melaporkan 4 galat pada kode saya sendiri | Diperbaiki; lint bersih |
| `pnpm audit`: `uuid` (lewat `exceljs`) | Ditutup dengan `overrides`; ekspor Excel diuji tulis dan baca |
| `pnpm audit`: `glob` dan `minimatch` di alat build Serwist | Diterima: hanya jalan saat build dengan masukan milik sendiri, tidak ikut ke server |
| Tes tugas panjang tema yang "marginal" sejak Revisi 4 | Diukur di mesin tenang: lulus 3 dari 3 di ponsel dan desktop. Kegagalan sebelumnya karena beban CPU bersama; bukan regresi |
| Tes warna radio membaca di tengah transisi | Kini menunggu sampai tenang |
| Cache aset, header keamanan, kompresi | Diperiksa, sudah sesuai (font setahun, ikon seminggu, header ketat); tidak diubah |
| Lembar QA belum memuat Wawasan dan notifikasi | 13 kasus area R7 ditambahkan (120 kasus) |

Yang **tidak** saya lakukan: optimasi kecepatan tambahan tanpa angka yang menunjukkan masalah. Waktu muat dan ukuran paket BA sudah dijaga sejak
Revisi 3; saya tidak menemukan pelanggaran baru dan tidak mau mengubah yang berjalan tanpa alasan. Angka kecepatan di server nyata baru bisa
diukur setelah penyebaran (`pnpm tools:perf`).

## 5. Pengujian

| Lapisan | Hasil |
|---|---|
| Lint, tipe, pemindai aturan | Bersih |
| Unit | 497 lulus |
| Integrasi, suite penuh | 1.292 lulus (23 berkas), termasuk 11 tes notifikasi dan matriks otorisasi 994 kasus |
| Playwright, putaran penuh | 347 lulus, 59 dilewati, 4 gagal. Dua kegagalan nyata diperbaiki: ekspektasi `color-scheme` di `revision-4.spec` (kini `only light`) dan saklar notifikasi 32 px di layar BA (kini 48 px). Satu tes (`feedback.spec`, toast koneksi) goyah karena beban dan lulus bila diulang. Setelah perbaikan saya menjalankan ulang berkas yang terkena (tata letak, revisi 4, notifikasi, toast, aksesibilitas: 116 lulus; tabrakan dan sasaran sentuh di ukuran sempit dan tablet: 16 lulus). Putaran penuh tidak diulang sesudahnya |
| Tes mode gelap paksa | Gagal sebelum perbaikan, lulus sesudahnya |

Tes tugas panjang tema (`theme.spec`) lulus pada putaran penuh ini.

## 6. Belum dilakukan

Tablet dan HP sungguhan (tema di peramban gelap, notifikasi tampil di layar), server Ubuntu, CI GitHub, pemindai keamanan ulang
(gitleaks, Semgrep, Trivy, ZAP, Schemathesis), uji beban, dan putaran penuh `pnpm verify` di server.
