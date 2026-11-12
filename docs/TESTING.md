# Pengujian (Testing)

Semua alat berjalan lokal. Tidak ada yang mengirim data ke layanan luar (alat pemindai hanya mengunduh
aturan atau basis data kerentanannya sendiri). Hasil disimpan di `docs/reports/` dan dirangkum di
`docs/reports/SECURITY_REPORT.md`. Angka ukur sebelum dan sesudah Revisi 1 ada di `docs/REPORT_REVISI_1.md`.

## 1. Lapisan tes

| Perintah | Isi | Butuh |
|---|---|---|
| `pnpm check:rules` | Daftar "jangan lakukan" dari CLAUDE.md sebagai pemindaian teks (tanda pisah panjang, dialog bawaan peramban, `<select>` dan input tanggal bawaan peramban, CDN, `dangerouslySetInnerHTML`, membaca header alamat klien di luar `client-ip.ts`, nama lama) | tidak ada |
| `pnpm lint`, `pnpm typecheck` | Biome, `tsc --noEmit` | tidak ada |
| `pnpm test:unit` | Logika murni: mesin KPI, anomali, aturan hari kerja, pencocokan nama dan pembaca laporan Guardian (termasuk kumpulan uji emas dan berkas berantakan), token desain (kontras dan clay), kalender, format berkas Excel baku, alamat klien, keamanan unggahan | tidak ada |
| `pnpm test:integration` | Layanan dan API nyata di PostgreSQL 18 (Testcontainers): matriks otorisasi tiap rute, aturan kerja, ekspor, Guardian, keamanan, pembatas laju, perangkat tepercaya, hari yang terlewat | Docker |
| `pnpm verify` | Semua di atas ditambah build produksi | Docker |
| `pnpm test:e2e` atau `pnpm verify:e2e` | Playwright pada build produksi, proyek `mobile` dan `desktop`, basis data sendiri `tractivity_e2e` | Docker (PostgreSQL dev menyala: `pnpm dev:up`) |
| `pnpm tools:shots`, `pnpm tools:perf` | Tangkapan layar dan angka kecepatan (bukan tes lulus/gagal). `NETWORK=fast3g` dan `CPU_THROTTLE=4` memperlambat jaringan dan CPU. Jangan jalankan bersamaan dengan e2e | build produksi |

Tes integrasi Revisi 4 (`tests/integration/revision-4.test.ts`): kata sandi Superadmin (kebijakan, pencabutan sesi, tidak
masuk log audit), Superadmin tersembunyi dari Manager, rute sistem, sesi dan kunci akun, shift dan catatan Data Traffic,
scorecard (skor, idempoten, hanya-tambah, berkas yang bukan gambar, multipart lewat rute, foto hanya untuk staf, snapshot
pertanyaan), stok realtime (hitungan terakhir dikurangi penjualan, pembatalan, hitungan SPV yang lebih baru),
penyusun klasifikasi (tidak menebak, penjelasan, nilai riwayat, penolakan), aktivitas, sepuluh muatan teks berbahaya
(SQL, XSS, templat, karakter pengganti LIKE) ke kotak cari, filter dan isian tersimpan, kursor berbahaya, dan penghapusan
data contoh. Tes unit baru: `stock-transfer`, `scorecard`, `classification`, `db-client`.

Satu syarat tes baru: kalau sebuah rute ditambah, `tests/integration/authorization.test.ts` otomatis
mengujinya untuk setiap peran (daftar rute dibuat oleh `pnpm registry:generate`).

## 2. Apa yang dijaga e2e

- Alur BA dari awal sampai akhir (buka hari, jual, batal, tutup, antrean offline, stok 0), alur
  Manager dan SPV, masuk dengan 2FA, perangkat tepercaya, penyerahan akun.
- `fit.spec.ts`: anggaran elemen menempel (28 persen layar ponsel potret) dan detektor tabrakan (kontrol
  saling menimpa, teks meluap atau terpotong, guliran ke samping) pada 8 ukuran layar (320x568, 360x740,
  390x844, 412x915, tablet 800x1280 dan 1280x800, 1366x768, 1920x1080), tema terang DAN gelap.
- `a11y.spec.ts`: axe (WCAG 2.1 A dan AA) di semua halaman, kedua tema, juga dengan dialog, sheet dan
  toast terbuka.
- `keyboard.spec.ts`: navigasi papan ketik (urutan Tab di halaman masuk, dialog mengunci fokus dan
  mengembalikannya, bilah navigasi, sheet Lainnya, cincin fokus terlihat).
- `reduced-motion.spec.ts`: dengan `prefers-reduced-motion` tidak ada transisi atau animasi di tombol,
  kartu, halaman, dialog dan kerangka muat.
- `theme.spec.ts`: ganti tema tanpa muat ulang dan tanpa long task di atas 100 ms pada CPU 4x lebih lambat.
- `security.spec.ts`: header keamanan dan CSP (nonce berubah tiap permintaan), `no-store` untuk yang
  berautentikasi, teks bebas tidak pernah jalan sebagai skrip, penolakan penulisan lintas asal.
- `revision-4.spec.ts` (Revisi 4): stok realtime dan saran pemindahan; scorecard dari formulir sampai foto yang
  terbuka, penolakan berkas yang bukan gambar, penyusun pertanyaan; penyusun klasifikasi (variabel, kelas, aturan, nilai,
  "Mengapa") untuk Manager dan hanya-baca untuk SPV; pilihan shift dan dua catatan Data Traffic sampai ke Manager;
  aktivitas; halaman Sistem, atur kata sandi, Superadmin tersembunyi dari Manager; aturan tampilan (warna nama
  `#17a57f`, bilah gulir hijau, jam, tema pertama terang), baris tabel yang tidak bergeser saat menu dibuka (posisi dan
  `layout-shift`), dan tautan WhatsApp administrator di halaman galat.
- `controls.spec.ts` (Revisi 3): dropdown (daftar, papan ketik, Esc), kalender (pilih hari, Esc), chip periode,
  halaman 20 baris dengan kontrol halaman, rangka dashboard (tanpa header di laptop, sakelar tema di bawah logo,
  hanya tombol tema di ponsel), Ctrl K dan halaman Bantuan.
- `links.spec.ts` (Revisi 3): membuka setiap halaman setiap peran, mengikuti setiap tautan di dalamnya, menolak
  tautan yang galat, menuju "#", keluar aplikasi atau membuka tab baru tanpa `rel="noopener"`, dan membuktikan menu
  tiap peran tidak menawarkan halaman terlarang.
- Setiap tes gagal bila ada galat konsol, pelanggaran CSP atau permintaan ke asal selain milik sendiri.

## 3. Keamanan

Tes (otomatis, di `pnpm verify` dan e2e):

| Berkas | Yang dibuktikan |
|---|---|
| `integration/security.test.ts` | BA tidak bisa membaca, membatalkan, menghitung atau menutup milik BA lain (jawabannya sama dengan "tidak ada"); SPV tidak bisa mengubah, menonaktifkan, mereset atau mengangkat Manager dan SPV; isian berlebih ditolak; token sesi tidak dipakai ulang dan disimpan sebagai hash; keluar mencabut sesi di server; kirim ganda bersamaan jadi satu; batas ukuran; galat tidak membocorkan isi dalam; masuk tidak membedakan nama yang tidak ada (jawaban dan waktu); kunci per alamat dengan header palsu dan alamat bersama |
| `integration/authorization.test.ts` | Setiap rute untuk setiap peran, tanpa sesi, dengan sesi rusak, wajib ganti sandi, 2FA belum aktif, akun nonaktif, penulisan tanpa Origin |
| `integration/trusted-devices.test.ts` | Perangkat tepercaya: hanya hash, tidak berlaku untuk akun lain, kedaluwarsa, dicabut otomatis, IDOR |
| `integration/rate-limits.test.ts` | Pembatas laju per pengguna dan per alamat, `Retry-After`, pesan Indonesia |
| `integration/export-safety.test.ts` | Rumus di CSV dan Excel dinetralkan (nama, outlet, alasan batal) |
| `unit/upload-safety.test.ts` | Bom zip, banyak berkas, terlalu banyak sel, sel terlalu panjang, tipe isi palsu, nama berkas, badan permintaan dihentikan di batas, isian berlebih |
| `unit/client-ip.test.ts` | Alamat klien untuk `cloudflare`, `caddy`, `none` dan header palsu |
| `e2e/security.spec.ts` | Header, CSP, XSS, CSRF |

Pemindai (dijalankan oleh orang, hasilnya di `docs/reports/security/`):

```
pnpm security:audit        # pnpm audit --prod
pnpm security:gitleaks     # rahasia di riwayat git
pnpm security:semgrep      # aturan TypeScript, Next.js, OWASP (telemetri mati)
pnpm security:trivy        # citra runner dan lockfile
pnpm security:zap          # ZAP baseline dan API scan dari docs/openapi.json
pnpm security:schemathesis # fuzzing API dari docs/openapi.json
```

ZAP dan Schemathesis MENYERANG aplikasi: hanya jalankan terhadap server uji di port 3200 dan basis data
`tractivity_load` (lihat bagian 4), tidak pernah terhadap server sungguhan. Server uji dijalankan dengan
`RATE_LIMIT_FACTOR=1000` supaya pembatas laju tidak menjawab 429 pada hampir semua serangan.

## 4. Beban dan ketahanan

```
pnpm load:prepare              # membuat basis data tractivity_load: 365 hari data contoh dan sesi siap pakai
bash scripts/load/serve.sh     # build produksi di :3200 (APP_URL=http://host.docker.internal:3200, RUNTIME_STATS=on)
node scripts/load/probe.mjs    # waktu tiap endpoint satu per satu
bash scripts/load/run.sh normal|peak|spike|soak   # k6 di Docker + cuplikan memori, event loop, koneksi
docker exec -i tractivity-dev-db-1 psql -U postgres -d tractivity_load -f - < scripts/load/explain.sql
node scripts/load/chaos.mjs    # kontainer app dibatasi 640 MB / 1,5 CPU; DB dimatikan, app dimatikan paksa, SIGTERM
```

Skenario k6 (`scripts/load/k6.js`): `normal` = 10 BA mencatat penjualan (jeda 10 detik, sekitar 20 kali
lebih cepat dari BA sungguhan) dan 3 dasbor yang memuat halaman lalu polling `live` tiap 15 detik;
`peak` = 5 kali lipat; `spike` = lonjakan ke 10 kali lipat; `soak` = `normal` selama 30 menit. Ambang
(p95): tulis penjualan 300 ms, layar Hari Ini 300 ms, endpoint dasbor 800 ms, ekspor 5 detik.
Hasil dan pembacaannya: `docs/reports/load/` dan `docs/SCALING.md`.

## 5. Yang tidak bisa diuji di sini

Dicatat jujur di `docs/REPORT_REVISI_1.md`: tablet BA sungguhan (sentuhan, kecepatan Chrome tablet,
tema baru di bawah cahaya toko), pemindaian QR dengan aplikasi autentikator sungguhan, pencetakan kode
pemulihan ke kertas, Cloudflare Tunnel dan Caddy dengan domain sungguhan (alamat klien di belakangnya diuji
dengan header, bukan dengan lalu lintas sungguhan), dan beban dari jaringan seluler toko.
