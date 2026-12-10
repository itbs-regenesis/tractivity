# Tractivity

**Regenesis Retail Productivity Tracker**: aplikasi web progresif (PWA) untuk mengukur produktivitas
Derma Advisor (DA) Uriage di outlet Guardian di Indonesia terhadap target yang ditetapkan Manager.

Tractivity bukan sistem kasir dan bukan sistem pengelolaan stok. Tidak ada harga, diskon, promosi,
faktur, pesanan, retur, persetujuan, lokasi GPS, maupun prospek. Nilai rupiah hanya dihitung dari harga daftar
produk untuk target DA; event dan promo dicatat untuk analisis saja. Notifikasi hanya berupa pengingat yang
diaktifkan sendiri oleh pengguna. Aplikasi dipasang sendiri (self hosted) di server perusahaan dan tidak
memakai layanan pihak ketiga.

**Versi terkini: 1.4.0** (Revisi 10: kalender event, target nominal Rp, analisis per DA; impor penjualan yang belum tercatat, dengan harga dari berkas). Riwayat versi ada di
[`CHANGELOG.md`](CHANGELOG.md) dan cara merilis di [`docs/RELEASING.md`](docs/RELEASING.md).

## Isi dokumen ini

1. [Fitur utama](#fitur-utama)
2. [Teknologi](#teknologi)
3. [Memulai pengembangan](#memulai-pengembangan)
4. [Perintah](#perintah)
5. [Struktur proyek](#struktur-proyek)
6. [Kualitas dan keamanan](#kualitas-dan-keamanan)
7. [Dokumentasi](#dokumentasi)
8. [Penyebaran](#penyebaran)
9. [Kontribusi dan pelaporan masalah](#kontribusi-dan-pelaporan-masalah)
10. [Versi dan rilis](#versi-dan-rilis)
11. [Kepemilikan](#kepemilikan)

## Fitur utama

| Peran | Yang dapat dilakukan |
|---|---|
| **DA** | Membuka hari kerja di salah satu toko kerjanya (boleh di banyak wilayah), memilih shift (Pagi, Middle, Siang), menghitung stok awal, mencatat tiap pelanggan dan transaksinya, mengisi Data Traffic (termasuk lama stok kosong dan aktivitas kompetitor), menghitung stok akhir, melihat performa dan riwayat sendiri. Bekerja juga saat sinyal putus; catatan terkirim sendiri. |
| **SPV** | Memantau semua DA dan outlet, melihat stok perkiraan tiap toko secara langsung beserta saran pemindahan stok, mengisi scorecard toko (dengan foto), menghitung stok di toko, melihat hasil klasifikasi toko dan aktivitas terbaru, mengelola akun DA beserta toko kerjanya, dan mengunduh data operasional. |
| **Manager** | Semua yang dapat dilihat SPV, ditambah KPI dan target, hari tidak bekerja, koreksi (dengan alasan dan tercatat), impor dan rekonsiliasi laporan Guardian, data master, ekspor data, pengaturan, log audit, penyusun pertanyaan scorecard, dan penyusun klasifikasi toko (variabel, kelas, aturan). |
| **Superadmin** | Semua yang dapat dilakukan Manager, ditambah mengatur kata sandi akun mana pun, melihat dan mengeluarkan sesi, membuka kunci akun, membaca percobaan masuk, serta melihat kondisi sistem, basis data, cadangan, dan data uji. |

Aturan produk yang mengikat (peran, jam bisnis, audit, pembatalan, waktu server) ada di
[`CLAUDE.md`](CLAUDE.md) dan [`docs/SPEC.md`](docs/SPEC.md). Semua tampilan berbahasa Indonesia.

## Teknologi

Next.js 16 (App Router, `output: 'standalone'`), React 19, TypeScript 6, PostgreSQL 18 dengan Drizzle
ORM, Zod 4, Tailwind 4 dan Radix, Recharts (hanya dasbor), Serwist (PWA), Argon2, Biome, Vitest,
Playwright, dan Docker Compose. Versi pasti ada di `package.json`; alasan tiap paket ada di
[`docs/DEPENDENCIES.md`](docs/DEPENDENCIES.md).

## Memulai pengembangan

Prasyarat: Node.js 24, pnpm 12 (`corepack enable`), dan Docker (untuk basis data pengembangan dan
tes integrasi).

```bash
pnpm install
pnpm dev:up          # PostgreSQL di Docker, menunggu sehat, lalu menjalankan next dev (membuat .env bila belum ada)
pnpm db:migrate      # sekali saja
pnpm db:seed         # 31 SKU dan pengaturan bawaan
pnpm seed:dummy      # data contoh: 2 Manager, 1 SPV, 10 BA, 10 wilayah, riwayat 90 hari
```

Buka `http://localhost:3000`. Akun contoh dan kata sandinya ditampilkan oleh `pnpm seed:dummy`; akun ini
hanya untuk pengembangan dan `pnpm purge:dummy` menghapus tepat data itu saja. `pnpm dev:down`
menghentikan basis data.

Data nyata dan data contoh tidak boleh berada dalam satu basis data. Untuk memuat data pilot nyata
(SKU, wilayah, outlet, akun DA, Manager, SPV) dan menyiapkan akun uji, lihat bagian 9 di
[`docs/DEPLOY.md`](docs/DEPLOY.md).

## Perintah

| Perintah | Fungsi |
|---|---|
| `pnpm verify` | Pemeriksaan aturan, lint, tipe, tes unit dan integrasi (Docker), build produksi |
| `pnpm verify:e2e` | Build lalu Playwright (ponsel dan desktop) pada server produksi |
| `pnpm quality` | Pemeriksaan cepat sebelum commit: aturan, lint, format, tipe, tes unit |
| `pnpm lint`, `pnpm format`, `pnpm typecheck` | Biome dan `tsc --noEmit` |
| `pnpm test:unit`, `pnpm test:integration`, `pnpm test:e2e` | Tiga lapisan tes |
| `pnpm check:rules` | Pemindai aturan "jangan lakukan" dari `CLAUDE.md` |
| `pnpm security:audit` | Audit kerentanan paket; pemindai lain: `security:gitleaks`, `security:semgrep`, `security:trivy`, `security:zap`, `security:schemathesis` |
| `pnpm db:generate`, `pnpm db:migrate`, `pnpm db:reset` | Migrasi basis data |
| `pnpm pilot:init`, `pnpm pilot:update`, `pnpm seed:qa`, `pnpm purge:dummy` | Data pilot, akun uji, data contoh QA, penghapusan data contoh |
| `pnpm assign:stores`, `pnpm history:import`, `pnpm history:sales` | Toko kerja DA dari sheet cakupan, impor history formulir, impor laporan penjualan (juga sesudah peluncuran, `--late-entry`) (semuanya memeriksa dulu, menulis hanya dengan `--apply`) |
| `pnpm docs:openapi`, `pnpm registry:generate` | Menghasilkan `docs/openapi.json` dan daftar rute |

Daftar lengkap ada di `package.json`. Pertama kali menjalankan tes uji ujung ke ujung:
`pnpm exec playwright install chromium`.

## Struktur proyek

```text
src/domain       logika murni (mesin KPI, anomali, klasifikasi, scorecard, rekonsiliasi Guardian, waktu)
src/server       layanan (use case), autentikasi, pembungkus HTTP, pekerjaan terjadwal, skema basis data
src/app          rute: /ba, /dasbor, /api/v1, manifest, service worker
src/components   layar per area dan kit UI bersama
src/lib          klien API, teks Indonesia, antrean offline, format
src/styles       tokens.css (ubah merek di sini) dan globals.css
tests            unit, integrasi (PostgreSQL sungguhan), e2e (Playwright)
drizzle          migrasi SQL
docker           Compose, bootstrap basis data, skrip cadangan dan pemulihan
scripts          perkakas baris perintah (data, pembangkit dokumen, pemindai)
docs             spesifikasi, arsitektur, panduan, laporan, keputusan
```

## Kualitas dan keamanan

- **Biome** untuk lint dan format, **TypeScript** mode ketat, dan pemindai aturan proyek
  (`pnpm check:rules`) berjalan pada setiap commit dan di CI.
- Tes unit (logika murni), tes integrasi pada PostgreSQL sungguhan (termasuk matriks otorisasi tiap
  rute dan uji teks berbahaya), serta tes uji ujung ke ujung pada ponsel dan desktop.
- Keamanan: sesi dan CSRF di server, otorisasi per rute, Argon2id, sidik jari atau wajah (passkey) opsional, batas sesi,
  pembatas laju, CSP ketat dengan nonce, log audit hanya-tambah, tanpa layanan luar.
  Pemindaian: gitleaks, semgrep, trivy, OWASP ZAP, schemathesis (`docs/reports/SECURITY_REPORT.md`).
- Rahasia hanya ada di `.env` dan folder `secrets/`; keduanya tidak pernah masuk Git.

## Dokumentasi

Indeks lengkap, dikelompokkan menurut pembaca, ada di [`docs/README.md`](docs/README.md).

## Penyebaran

Jalur singkat untuk server Ubuntu sendiri: [`docs/DEPLOY_CEPAT.md`](docs/DEPLOY_CEPAT.md). Penjelasan tiap
langkah, cadangan, pemulihan, dan pembaruan: [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Kontribusi dan pelaporan masalah

Cara bekerja, aturan commit, dan daftar periksa sebelum permintaan tarik ada di
[`CONTRIBUTING.md`](CONTRIBUTING.md). Kerentanan keamanan dilaporkan secara tertutup sesuai
[`SECURITY.md`](SECURITY.md). Riwayat perubahan per revisi ada di [`CHANGELOG.md`](CHANGELOG.md).

## Versi dan rilis

Versi mengikuti [Semantic Versioning](https://semver.org/lang/id/). Setiap rilis adalah tag Git beranotasi
`vX.Y.Z` di cabang `main` dengan catatan rilis di [`docs/releases/`](docs/releases/); GitHub Release dibuat
otomatis dari tag itu. Revisi 1 sampai 8 ditandai `v0.2.0` sampai `v0.9.0`, MVP `v0.1.0`, dan versi produksi
pertama `v1.0.0`. Langkah merilis dan memasang ke server: [`docs/RELEASING.md`](docs/RELEASING.md).

## Kepemilikan

Perangkat lunak ini dikembangkan untuk Regenesis dan dipakai secara internal. Bukan perangkat lunak sumber
terbuka: semua hak dipegang pemiliknya (lihat [`LICENSE`](LICENSE)), dan kode tidak boleh disebarkan di luar
perusahaan tanpa izin tertulis. Repositori GitHub-nya harus **privat**.
