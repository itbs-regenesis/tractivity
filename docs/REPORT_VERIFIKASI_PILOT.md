# Laporan verifikasi sebelum pilot

Tanggal 10 November 2026. Cakupan: tumpukan produksi di Docker, pemasang server, pengujian otomatis, pemindaian
keamanan, dan pemeriksaan manual. Lembar QA untuk penguji pilot: `docs/QA_PILOT_TESTING.xlsx` (dan `.md`).

## 1. Kesimpulan

- **Layak untuk pilot**, dengan syarat di bagian 6 (yang belum bisa diuji dari mesin ini: pemasang di Ubuntu sungguhan,
  HTTPS dengan domain sungguhan, OpenVPN).
- Tumpukan produksi (`docker/compose.yml`) dibangun dan dijalankan sungguhan di Docker: aplikasi sehat, migrasi
  terapan, cadangan dibuat, uji pemulihan lulus, data nyata termuat lewat kontainer `tools`.
- Pemindaian keamanan menemukan **satu cacat nyata** (500 pada masuk dengan karakter NUL), kini diperbaiki dengan tes.
  Tidak ada kebocoran rahasia, temuan kode, atau kerentanan pada paket aplikasi. Sisa temuan: paket sistem Debian pada
  citra Docker yang belum punya perbaikan, dan tiga kerentanan sedang pada paket pembangunan (bagian 4).
- Nilai terakhir pengujian otomatis ada di bagian 3.

## 2. Tumpukan produksi di Docker (proyek uji terpisah, lalu dihapus)

| Pemeriksaan | Hasil |
|---|---|
| Bangun citra `runner` dan `tools`, `docker compose up -d --build` | Berhasil; `db` sehat, `migrate` selesai, `app` sehat, `backup` jalan |
| `/api/ready` | `{"status":"ready","checks":{"database":"ok","migrations":"current"}}` |
| Port | Hanya `app` di `127.0.0.1:3000`; basis data dan cadangan tidak dipublikasikan ke host |
| Header | HSTS, CSP dengan nonce, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP dan CORP; tanpa `X-Powered-By`; halaman berautentikasi `no-store` |
| Cadangan | `backup.sh` menghasilkan `.dump` yang bisa dibaca kembali |
| Uji pemulihan | `restore-test.sh` lulus: pengguna 6 dan log audit 9 pulih di basis data uji; basis data asli tidak tersentuh |
| Data nyata di kontainer | `pilot-init` lewat `tools`: 31 produk, 18 wilayah, 73 outlet, 4 BA, Manager dan SPV, tanpa masalah |
| `doctor.sh` | Berfungsi; mendeteksi dengan benar penyimpangan uji lokal (alamat http, jam Windows, tanpa fail2ban) |
| `shellcheck` | `install.sh`, `doctor.sh`, `update.sh`, `backup.sh`, `restore.sh` bersih setelah satu perbaikan kecil |
| Pembuatan `.env` oleh pemasang | Logika (rahasia acak, domain, profil, `TRUSTED_PROXY`) diuji terpisah: hasil benar, tanpa nilai `CHANGE_ME` |

## 3. Pengujian otomatis

| Lapisan | Hasil |
|---|---|
| `pnpm verify` (aturan, lint, typecheck, unit, integrasi, build produksi) | Lulus seluruhnya: unit 448 (35 berkas), integrasi 986 (19 berkas) |
| E2E Playwright, ponsel dan desktop, build produksi | 245 lulus, 26 dilewati sesuai rancangan, 0 gagal yang konsisten. Dua tes bergantung beban mesin gagal pada putaran penuh dan **lulus saat dijalankan sendiri dan pada percobaan ulang**: waktu ganti tema pada CPU 4 kali lebih lambat, dan toast "Kamu sedang offline" |
| Alur akun nyata di peramban (putaran sebelumnya) | BA, Manager dan SPV: masuk, ganti kata sandi, 2FA, hari kerja dan penjualan, tanpa galat konsol |
| Tes baru putaran ini | `body-nul.test.ts`, satu kasus di `security.test.ts` (NUL), `setup-status.test.ts`, `fonts.test.ts`, `export-format.test.ts`, `links.spec.ts`, `controls.spec.ts` |

## 4. Keamanan

| Alat | Cakupan | Hasil |
|---|---|---|
| `pnpm audit --prod` | paket aplikasi | 3 sedang: `uuid` di `exceljs` (butuh argumen `buf` yang tidak kami pakai), `glob` dan `minimatch` di `@serwist/turbopack` (alat pembangun layanan pekerja, tidak ikut ke citra produksi). Diterima; pantau pembaruan |
| gitleaks | 102 commit riwayat git | Tidak ada kebocoran |
| Semgrep (TypeScript, Next.js, OWASP) | seluruh kode | 0 temuan |
| Trivy, lockfile | `pnpm-lock.yaml` | 0 kerentanan |
| Trivy, citra `tractivity:latest` | OS dan paket | 35 HIGH/CRITICAL, **semuanya paket Debian 12** (util-linux, zlib, ncurses, perl, systemd) tanpa versi perbaikan dari Debian; 0 pada paket Node. Dimitigasi: kontainer non root, `cap_drop ALL`, `no-new-privileges`, tanpa port ke jaringan. Bangun ulang citra berkala (`update.sh`) agar perbaikan Debian masuk |
| OWASP ZAP, pemindaian API (Manager, BA) | 79 operasi dari OpenAPI | 0 gagal, 0 peringatan; 120 aturan lulus |
| OWASP ZAP, baseline | halaman publik | 4 peringatan rendah atau informasi (pengalihan besar ke login, COEP tidak dipasang, tidak dapat disimpan di cache); tidak ada yang perlu tindakan |
| Schemathesis | 79 operasi, 600 detik | Satu cacat nyata dan satu ketidaksesuaian skema, **keduanya diperbaiki**; sisanya kelas yang sudah didokumentasikan (bagian bawah) |

**Cacat yang ditemukan dan diperbaiki**
1. `POST /auth/login` dengan karakter NUL di nama pengguna menjawab 500 (PostgreSQL tidak menyimpan NUL). Kini semua rute
   menolak NUL di isi dan query sebagai 400 `VALIDATION_FAILED` (`containsNul`, tes unit dan integrasi). Tidak ada
   kebocoran data, tetapi 500 di rute yang bisa dipanggil siapa saja.
2. Skema respons `bucket` pada tren menolak `1999-12-27` (Senin pekan pertama tahun 2000). Skema dilonggarkan.

**Kelas temuan Schemathesis yang diterima** (dijelaskan di `docs/reports/SECURITY_REPORT.md` 4.4): `TRACE` dijawab 500
oleh Next sebelum kode kita berjalan (Caddy menolaknya dengan 405; Cloudflare tidak meneruskannya), 405 tanpa header
`Allow`, parameter cookie yang dikirim sebagai header, dan `cursor` buatan yang ditolak dengan benar.

**Pemeriksaan manual pada tumpukan produksi**
- Tanpa login: `/api/v1/users`, `/sales`, `/settings`, `/exports/all` menjawab 401.
- CSRF: `POST` tanpa header khusus dan dengan `Origin` asing menjawab 403 `CSRF_REJECTED`.
- Masuk gagal: lima kali 401, lalu 429 `ACCOUNT_LOCKED` (15 menit). Nama pengguna tidak ada dan kata sandi salah
  menjawab pesan yang sama. Kejadian tercatat di audit (`auth.login_failed`, `auth.login_locked`).
- Badan permintaan 2 MB ditolak 400. 404 jelas untuk alamat yang tidak ada.

## 5. Yang ditambahkan untuk pemasangan (permintaan Anda)

`docker/ops/install.sh` (pemasang satu perintah), `docker/ops/doctor.sh` (pemeriksa kesehatan dan keamanan),
`docs/DEPLOY_CEPAT.md` (panduan dengan domain `tractivity.regenesis.co.id`, OpenVPN hanya untuk admin, jalur Caddy atau Cloudflare
Tunnel), dan lembar QA pilot (84 kasus, sheet temuan, ringkasan otomatis).

## 6. Belum bisa diuji dari sini (jujur)

- **`install.sh` dari server Ubuntu kosong**: bagian apt, ufw, fail2ban, pemasangan Docker, NTP. Yang diuji adalah bagian
  Docker, `.env`, build, cadangan, pemulihan, data nyata, dan `doctor.sh`. Jalankan sekali di server sungguhan sebelum hari pilot.
- **HTTPS dengan domain sungguhan** (sertifikat Let's Encrypt atau Cloudflare), penentuan alamat pengunjung di balik
  Caddy atau Tunnel (ikuti `docs/DEPLOY.md` 4.1 setelah pasang), dan akses dari data seluler.
- **OpenVPN dan pembatasan SSH** (`--ssh-from`): bergantung pada jaringan Anda.
- **Tablet BA sungguhan**, pemasangan PWA di Chrome tablet itu, sinyal toko sebenarnya.
- **Uji beban baru** dan **Strix** (butuh keputusan Anda, lihat `scripts/security/README.md`).
- Pindai QR 2FA dengan aplikasi autentikator sungguhan (kode diuji dengan menghitungnya).
- Pengujian penetrasi manual oleh pihak ketiga.
