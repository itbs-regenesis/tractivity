# Laporan keamanan (Revisi 1, Tahap 6)

Diambil 29 Oktober 2026 pada build produksi Retail Tracker. Semua alat berjalan lokal di mesin
pengembang (Docker Desktop, Windows). Tidak ada data yang dikirim ke luar selain yang diunduh alat itu
sendiri (aturan Semgrep, basis data kerentanan Trivy). Serangan (ZAP, Schemathesis, k6) hanya diarahkan ke
server uji di port 3200 dengan basis data buangan `uriage_load` berisi data contoh. Berkas mentah ada di
`docs/reports/security/`. Cara menjalankan ulang: `docs/TESTING.md` bagian 3 dan `scripts/security/README.md`.

## 1. Ringkasan

| Alat | Hasil | Status |
|---|---|---|
| `pnpm audit --prod` | 1 temuan sedang: `uuid` (via `exceljs`) | Diterima, alasan di 4.1 |
| gitleaks (90 komit) | 8 temuan, semuanya kata sandi uji atau kunci 2FA contoh yang terdokumentasi | Bukan rahasia; jalur diberi izin di `.gitleaks.toml`; sekarang 0 |
| Semgrep (693 aturan TypeScript, Next.js, OWASP) | 2 temuan: 1 nyata (diperbaiki), 1 salah positif pada skrip uji | Sekarang 0 |
| Trivy, citra `runner` | 0 temuan Node.js (6 sebelum npm dibuang dari citra); 57 temuan paket OS Debian | Paket OS diterima, alasan di 4.2 |
| Trivy, `pnpm-lock.yaml`, Dockerfile, Compose | 0 HIGH atau CRITICAL | Bersih |
| OWASP ZAP, API scan (Manager dan BA, dari `openapi.json`) | 0 gagal, 0 peringatan, 120 pemeriksaan lulus per lintasan | Bersih |
| OWASP ZAP, baseline | 0 gagal, 4 peringatan rendah atau informasi | Satu diperbaiki (CORP), sisanya diterima, 4.3 |
| Schemathesis (tiga putaran, 69 sampai 76 operasi, sekitar 48.000 kasus per putaran) | 8 server error 500 nyata (tanggal mustahil); setelah perbaikan hanya `TRACE` | Diperbaiki, tes regresi; sisanya dokumentasi, 4.4 |
| Tes keamanan otomatis | 26 tes integrasi (`security.test.ts`) dan banyak lainnya, e2e `security.spec.ts` | Hijau |

Tidak ada temuan tingkat sedang atau lebih tinggi yang belum ditangani atau belum dijelaskan.

## 2. Temuan yang diperbaiki

| # | Temuan | Tingkat | Ditemukan oleh | Perbaikan | Bukti |
|---|---|---|---|---|---|
| S1 | Ekspor CSV dan Excel tidak menetralkan rumus: alasan batal yang diketik BA atau nama yang diisi pengguna yang diawali `=`, `+`, `-`, `@` dijalankan Excel di komputer Manager | Sedang (dampak tinggi bila dibuka) | Audit kode untuk Tahap 6 | `neutralizeCell` untuk semua sel teks (D86) | `export-safety.test.ts` (CSV dan XLSX, tiap jenis ekspor), `upload-safety.test.ts` |
| S2 | Unggahan XLSX: pustaka membuka arsip zip sebelum ada batas ukuran terurai (bom zip) | Sedang | Audit | Daftar isi zip dibaca tanpa membuka, ditolak bila lebih dari 60 MB terurai, 200 berkas atau zip64; batas baris, kolom, sel (D85) | `upload-safety.test.ts` (bom 200 MB dalam 200 KB ditolak tanpa dibuka) |
| S3 | Badan permintaan ditampung penuh di memori sebelum ukurannya dicek | Rendah sampai sedang (DoS) | Audit | Dibaca bertahap dan dihentikan di batas (`readBounded`) | `upload-safety.test.ts` |
| S4 | Alamat klien: `X-Forwarded-For` entri terakhir untuk semua, dan `X-Real-IP` sebagai cadangan (bisa dipalsukan bila port 3000 terjangkau atau di belakang Tunnel) | Sedang | Audit (poin pemilik) | `TRUSTED_PROXY` dengan satu header tepercaya per pintu masuk (D82); aturan `check:rules` agar header itu tidak dibaca di tempat lain | `client-ip.test.ts`, `security.test.ts` (header palsu) |
| S5 | Kunci masuk per alamat dihitung per percobaan: satu orang di kantor bersama bisa mengunci rekan-rekannya | Rendah | Audit | Dihitung per nama pengguna berbeda (D83) | `security.test.ts` |
| S6 | AES-GCM untuk rahasia 2FA tanpa panjang tag yang dinyatakan (Node menerima tag 4 byte) | Sedang (teoretis, butuh akses tulis ke basis data) | Semgrep `gcm-no-tag-length` | Tag 16 byte dinyatakan dan diperiksa | `auth-totp.test.ts` |
| S7 | Tanggal seperti `0000-00-00` lolos pola lalu jadi 500 di PostgreSQL pada 8 rute (analitik, Penjualan, Hari kerja, Capaian, KPI, target, hari libur) | Rendah (500, tidak bocor isi) | Schemathesis | `dateText()` hanya hari nyata tahun 2000 sampai 2099, `monthText()` sama | `security.test.ts` (7 tanggal salah di 9 rute) |
| S8 | Isian berlebih (`role`, `passwordHash`, `price`) dibuang diam-diam, bukan ditolak | Rendah | Audit (poin pemilik) | Ditolak 400 dengan nama kolom (D84); pengaturan dengan kunci asing juga | `security.test.ts` |
| S9 | Token sesi tetap sama setelah ganti kata sandi (token yang bocor sebelumnya tetap hidup di perangkat ini) | Rendah | Audit (poin pemilik) | Semua sesi diakhiri dan perangkat ini mendapat sesi baru | `auth.test.ts` |
| S10 | Tidak ada batas laju untuk unduhan, kueri berat, unggahan, dan permintaan tanpa sesi | Rendah | Audit (poin pemilik) | Batas terpusat (D90) | `rate-limits.test.ts`, `rate-limit.spec.ts` |
| S11 | Nama berkas unggahan disimpan apa adanya (folder, karakter kendali, pengarah teks) | Rendah | Audit | `safeFileName` | `upload-safety.test.ts` |
| S12 | Zip dinamai `.csv` diperlakukan sebagai teks | Rendah | Audit | Ditolak dari isinya | `upload-safety.test.ts` |
| S13 | Buka hari yang dikirim ganda bersamaan: salinan yang kalah menerima 409, bukan hari yang sama (idempotensi tidak penuh) | Rendah (fungsional) | Tes kirim ganda | Salinan yang kalah mendapat hari yang menang | `security.test.ts` |
| S14 | Citra `runner` membawa npm dan corepack dengan `undici` dan `brace-expansion` yang rentan (6 temuan HIGH) padahal tidak dipakai saat berjalan | Rendah (tidak terjangkau) | Trivy | Dibuang dari citra (D92) | Trivy: 0 temuan Node.js |
| S15 | Saat basis data mati, API menjawab 500 polos "Terjadi kesalahan" | Rendah (kejelasan) | Uji kekacauan | Kode `SERVICE_UNAVAILABLE`, 503 dengan `Retry-After` dan pesan Indonesia | `http-core.test.ts`, `chaos.mjs` |
| S16 | Header `Cross-Origin-Resource-Policy` tidak ada | Rendah | ZAP baseline | `same-origin` | `security.spec.ts` |

## 3. Yang diperiksa dan sudah benar (dibuktikan oleh tes)

- **IDOR**: BA-A terhadap `GET /sales/{id}`, `GET /shifts/{id}`, batal, hitung stok, tutup hari, dan semua daftar:
  jawaban sama dengan "tidak ada" (tidak membocorkan keberadaan), tidak ada perubahan.
- **SPV terhadap akun Manager atau SPV**: tidak bisa mengubah, menonaktifkan, mereset kata sandi, mereset 2FA,
  mengangkat peran, atau membuat akun Manager atau SPV; peran tidak berubah.
- **Matriks otorisasi**: setiap rute untuk setiap peran, tanpa sesi, sesi rusak, wajib ganti sandi, 2FA belum
  aktif, akun nonaktif, penulisan tanpa Origin (`authorization.test.ts`).
- **CSRF**: Origin salah atau header khusus hilang ditolak (integrasi dan e2e).
- **Cookie**: HttpOnly, SameSite, Secure di HTTPS, hanya hash token di basis data; token baru di tiap masuk dan
  cookie kiriman penyerang tidak dipakai (fiksasi sesi); keluar mencabut sesi di server.
- **Kirim ganda bersamaan**: delapan penjualan dengan `client_uuid` sama menjadi satu; enam buka hari menjadi satu;
  dua belas ketukan menjadi satu (juga di Docker setelah proses dimatikan paksa).
- **Masuk**: nama tidak ada, kata sandi salah dan akun nonaktif menjawab sama; waktu tidak berbeda berarti
  (hash tiruan; tes mensyaratkan rasio median nama tak dikenal terhadap nama dikenal antara 0,6 dan 1,6 pada 7 percobaan); kunci per nama setelah 5 gagal; kode 2FA salah dihitung
  sebagai kegagalan; log audit tanpa kata sandi.
- **Galat tidak membocorkan isi dalam**: tidak ada stack, SQL, nama tabel, atau path pada 5 jenis galat.
- **Header** (e2e `security.spec.ts`): CSP dengan nonce yang berubah tiap permintaan tanpa `unsafe-eval` dan
  `unsafe-inline` pada skrip, `frame-ancestors 'none'`, HSTS di produksi, `nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy`, `Permissions-Policy`, `Cache-Control: no-store` untuk semua yang berautentikasi.
- **XSS**: muatan `<img onerror>`, `<script>`, `<svg onload>`, `javascript:` pada nama wilayah, outlet dan akun
  ditampilkan sebagai teks di Master, Pengguna dan Log audit; tidak ada skrip jalan, tidak ada dialog. Tidak ada
  `dangerouslySetInnerHTML` di kode (aturan `check:rules`).
- **Serangan aktif ZAP** pada seluruh rute selain akun dan sesi, sebagai Manager dan sebagai BA (masing-masing
  sampai 15 menit): 0 gagal dan 0 peringatan; permintaan yang salah dijawab 400 yang rapi (194 per lintasan).

## 4. Diterima, dengan alasan

### 4.1 `uuid` di `exceljs` (pnpm audit, sedang)
Advis menyangkut `uuid` v3, v5 dan v6 bila argumen `buf` diberikan. `exceljs` memanggil `uuid` hanya sebagai
`v4()` tanpa argumen (satu tempat: `cf-rule-ext-xform.js`, untuk ID aturan format bersyarat). Tidak terjangkau. Menimpa versi (`overrides`) berisiko mematahkan
`exceljs`, yang hanya dipakai untuk membaca dan menulis berkas di sisi server. Ditinjau lagi bila `exceljs`
merilis versi baru.

### 4.2 Paket OS di citra Debian (Trivy, 57 HIGH dan 1 CRITICAL)
`bsdutils`, `util-linux`, `mount`, `libblkid1`, `libmount1`, `libsmartcols1`, `libuuid1`, `gzip`, `libacl1`,
`libsystemd0`, `libtinfo6`, `ncurses-*`, `perl-base`, `zlib1g`. Status Debian: `affected` tanpa perbaikan
tersedia (51), `fix_deferred` (5), `will_not_fix` (1: CVE-2023-45853, `zlib1g` minizip, yang tidak dipakai).
Tidak ada yang dijalankan aplikasi (hanya `node server.js`), kontainer tanpa shell yang terbuka, tanpa
kapabilitas (`cap_drop: ALL`, `no-new-privileges`), port hanya `127.0.0.1`. Mitigasi: bangun ulang dengan `--pull`
tiap bulan (`docker/ops/update.sh`) agar perbaikan Debian ikut masuk.

### 4.3 Peringatan ZAP baseline
- *Big Redirect Detected*: pengalihan 307 ke halaman masuk membawa badan HTML kecil; tidak ada data.
- *Non-Storable Content*, *Storable but Non-Cacheable*: `Cache-Control: no-store` memang disengaja untuk
  halaman dan API berautentikasi; berkas statis berfingerprint boleh disimpan.
- *Cross-Origin-Embedder-Policy missing*: COEP hanya perlu untuk isolasi lintas asal (`SharedArrayBuffer`),
  yang tidak dipakai; `require-corp` berisiko memutus sumber daya tanpa keuntungan.
- *Modern Web Application*: informasi.

### 4.4 Catatan Schemathesis (bukan kerentanan)
- `TRACE` dijawab 500 polos oleh Next sebelum kode kita berjalan (tidak memantulkan isi; ada tes).
  Aplikasi tidak bisa mencegatnya; Caddy menolaknya dengan 405 (`docker/caddy/Caddyfile`).
- 405 tanpa header `Allow` untuk metode yang tidak dideklarasikan: perilaku Next; tanpa dampak keamanan.
- "Schema-violating request accepted" untuk parameter cookie: artefak, sesi dikirim sebagai header `Cookie`,
  bukan lewat parameter cookie yang dideklarasikan.
- "Schema-valid request rejected": tanggal yang lolos pola tetapi bukan hari nyata (30 Februari), dan `cursor`
  yang bukan hasil kami (buram dengan sengaja, 400 benar). Kolom asing kini dideklarasikan terlarang di OpenAPI.

## 5. Tidak dicakup

- Pengujian penetrasi manual oleh pihak ketiga.
- Cloudflare Tunnel dan Caddy dengan domain sungguhan: penentuan alamat klien diuji dengan header, bukan lalu
  lintas sungguhan. Setelah pemasangan, ikuti pemeriksaan di `docs/DEPLOY.md` 4.1.
- Keamanan ponsel atau tablet BA (kunci layar, perangkat hilang): sesi bisa dicabut dari halaman Akun atau oleh
  atasan; antrean offline berada di penyimpanan peramban perangkat itu.
- Serangan fisik terhadap server, dan kerentanan paket OS yang belum diketahui saat laporan ini.


## Putaran 10 November 2026 (sebelum pilot)

Ringkasan di `docs/REPORT_VERIFIKASI_PILOT.md` bagian 4. gitleaks (102 commit) bersih, Semgrep 0 temuan, Trivy lockfile 0,
ZAP API 0 gagal (120 lulus) dan baseline 4 peringatan rendah, `pnpm audit --prod` 3 sedang pada paket pembangunan.
Trivy citra: 35 HIGH/CRITICAL pada paket Debian 12 tanpa perbaikan tersedia (0 pada paket Node). Schemathesis menemukan
satu 500 nyata (NUL pada masuk, S8, D122) dan satu skema respons yang terlalu ketat (`bucket` 1999-12-27); keduanya
diperbaiki dengan tes.

| # | Temuan | Tingkat | Perbaikan | Tes |
|---|---|---|---|---|
| S8 | NUL di nama pengguna pada masuk menjadi 500 | Rendah (500, tidak bocor isi) | `containsNul` di `route()` untuk isi dan query | `body-nul.test.ts`, `security.test.ts` |

## 7. Revisi 8 (peluncuran produksi), diambil 24 November 2026

Pemeriksaan ulang setelah perubahan autentikasi dan fitur baru. Semua dijalankan lokal, tanpa data nyata.

### 7.1 Alat

| Alat | Hasil |
|---|---|
| `pnpm audit --prod` | 2 temuan sedang, keduanya `glob` dan `minimatch` di dalam alat build Serwist (hanya berjalan saat build, D156). `uuid` dan Next.js tidak lagi muncul |
| gitleaks (125 komit, termasuk Revisi 8) | tidak ada kebocoran |
| Semgrep (96 aturan TypeScript, Next.js, OWASP pada 524 berkas yang dilacak git) | 0 temuan. Jumlah aturan lebih kecil daripada pengambilan 29 Oktober (693) karena paket aturan yang diunduh hari ini lebih sedikit; aturan dan versinya tidak diperiksa lebih jauh |
| Trivy, citra `runner` dibangun dari kode ini | 0 temuan paket Node.js; 38 temuan HIGH atau CRITICAL pada paket OS Debian (sebelumnya 57), diterima dengan alasan 4.2 |
| Trivy, `pnpm-lock.yaml`, Dockerfile, Compose | 0 HIGH atau CRITICAL |
| OWASP ZAP dan Schemathesis | **Tidak dijalankan ulang.** Keduanya menyerang server uji di port 3200 dengan basis data buangan berisi data setahun (`pnpm load:prepare`) dan memerlukan unduhan citra besar. Permukaan yang berubah (autentikasi, rute baru) dicakup oleh matriks otorisasi untuk 122 berkas rute dan tes keamanan integrasi. Disarankan dijalankan sekali sebelum pembukaan akses, lihat `scripts/security/README.md` |
| Tes keamanan dan otorisasi | hijau: `authorization.test.ts`, `security.test.ts`, `passkeys.test.ts`, `sessions.test.ts`, `rate-limits.test.ts`, e2e `security.spec.ts` |

### 7.2 Perubahan yang menyentuh keamanan, dan yang diperiksa

| # | Perubahan | Risiko yang dipikirkan | Yang membatasi risiko | Bukti |
|---|---|---|---|---|
| R8-1 | **2FA dihapus** dari alur masuk (keputusan pemilik, D151) | Manager, SPV, dan Superadmin kini hanya dilindungi kata sandi atau passkey. Ini penurunan perlindungan, dan pemilik harus tahu | Kata sandi minimal 10 karakter dan bukan kata sandi umum; penguncian akun dan alamat; batas laju; sesi 20 menit idle dan 12 jam mutlak; passkey (sidik jari atau wajah) sebagai pilihan yang lebih kuat; reset kata sandi oleh Manager mencabut passkey dan semua sesi | `auth.test.ts`, `sessions.test.ts`, `passkeys.test.ts`, `rate-limits.test.ts` |
| R8-2 | **Passkey (WebAuthn)** | Pemutaran ulang jawaban, klon kredensial, asal salah, mendaftar tanpa pemeriksaan pengguna | Tantangan sekali pakai berumur 5 menit, asal dan RP ID dicek terhadap `APP_URL` (harus https, gagal tertutup bila berbeda), verifikasi pengguna wajib, penghitung yang tidak naik ditolak sebagai kemungkinan klon, perangkat tak dikenal dan asal salah dijawab sama, perangkat bisa dicabut (sendiri atau oleh Superadmin), akun nonaktif tidak bisa masuk | `passkeys.test.ts` (perangkat virtual) |
| R8-3 | **Sesi** idle dan mutlak, cookie sesi tanpa Max-Age, polling latar tidak memperpanjang | Sesi yang tidak pernah berakhir di tablet bersama | Server yang memutuskan (bukan peramban), batas bisa diatur Superadmin dalam rentang aman, pemutusan tercatat di log audit | `sessions.test.ts` |
| R8-4 | **Cangkang offline DA** di service worker (D155) | Menyimpan halaman berotentikasi atau data seseorang di perangkat bersama | Hanya enam dokumen yang sama untuk semua orang dan tanpa data siapa pun, jalur persis, hanya jawaban 200 biasa, dikosongkan saat keluar dan saat pembaruan; identitas dibaca dari perangkat hanya bila server tidak bisa dijawab; catatan akun lain menunggu pemiliknya dan tidak terkirim atas nama orang lain | `offline-shell.spec.ts` (dokumen tidak memuat id, username, atau nama; dua orang mendapat dokumen yang sama), `outbox.test.ts` |
| R8-5 | **Ubah username** oleh Superadmin | Pengambilalihan akun lewat nama, tabrakan nama, sesi lama tetap hidup | Hanya Superadmin (rute dan layanan), alasan wajib, unik tanpa memperhatikan huruf besar atau kecil, nama cadangan ditolak, semua sesi akun berakhir, passkey tetap milik akun, tercatat dengan nama lama dan baru | `username-change.test.ts` |
| R8-6 | **Ekspor untuk SPV** | SPV mengunduh data pelanggan, akun, atau log audit | Aturan peran di server per jenis ekspor (bukan hanya menu), log penjualan SPV tanpa kolom pelanggan, lembar kerja SPV hanya data operasional, tiap unduhan dicatat dengan filternya dan bendera data pribadi | `exports-full.test.ts` (semua jenis, CSV dan Excel, tanpa nomor atau nama pelanggan), `field-data.spec.ts` |
| R8-7 | **Notifikasi push** | Kunci server bocor atau salah, alamat langganan bocor, kegagalan diam-diam | Pasangan kunci diperiksa bentuk dan kecocokannya, kunci publik tidak dibagikan bila salah, alamat langganan harus https dan milik pengguna itu, alamat tidak masuk log audit, status dan alasan kegagalan ditampilkan, kunci privat tidak pernah ditampilkan atau dicatat | `push-status.test.ts`, `notifications.test.ts` |
| R8-8 | **`pnpm launch:accounts`** (skrip server) | Kata sandi sementara bocor, skrip mengubah akun yang salah | Rencana secara bawaan, berhenti bila ada ambiguitas (lebih dari satu SPV, nama dipakai, peran berbeda), kata sandi sementara dicetak sekali dan ditulis hanya ke berkas yang diminta (mode 0600), tabel akhir tanpa kata sandi, semua perubahan lewat layanan yang tercatat di log audit | `launch-accounts.test.ts` (termasuk baris perintah) |
| R8-9 | **Klasifikasi manual, matriks nilai, ekspor klasifikasi** | SPV mengubah data yang bukan haknya | Rute `manual` boleh untuk SPV, Manager, Superadmin dan DA mendapat 403; pembangun, matriks, dan pratinjau hanya Manager; semua perubahan tercatat dengan sebelum dan sesudah, tidak ada yang dihapus | `classification-r6.test.ts` (matriks izin) |
| R8-10 | **Hari libur untuk semua DA**, hari libur mundur | Pengubahan target yang sudah berjalan tanpa jejak | Hanya Manager dan Superadmin, alasan lima huruf untuk tanggal lampau, tercatat dengan tanda mundur | `days-off.test.ts` |
| R8-11 | **Next.js 16.4.6** | Dua temuan sedang `use cache` pada 16.2 sampai 16.4.4 | Aplikasi tidak memakai `use cache`; tetap dinaikkan ke versi yang diperbaiki (D156) | `pnpm audit --prod` |
| R8-12 | **Tabel**: `overflow-wrap: break-word` hanya untuk token yang melebihi lebar kolom terlebar | Teks bermusuhan yang sangat panjang merusak tata letak | Teks tetap hanya teks (React meloloskan), tidak pernah HTML; uji teks bermusuhan e2e tetap hijau | `security.spec.ts`, `revision-5.spec.ts` |

### 7.3 Yang tidak diubah dan tetap benar

Matriks otorisasi untuk setiap rute (`authorization.test.ts`) dijalankan ulang bersama rute baru (122 berkas rute); CSRF, cookie, Origin, pembatas laju, CSP dengan nonce, dan log audit hanya-tambah tidak berubah.

### 7.4 Risiko yang tersisa

1. Tanpa 2FA, kata sandi yang bocor cukup untuk masuk sebagai Manager atau Superadmin. Mitigasi: anjurkan passkey untuk akun staf dan Superadmin; pertimbangkan untuk mewajibkan passkey bagi Superadmin di revisi berikutnya.
2. Uji lewat perangkat sungguhan untuk passkey dan push belum dilakukan.
3. Dua temuan sedang `glob` dan `minimatch` pada alat build Serwist tetap ada (hanya berjalan saat build pada berkas proyek sendiri).
