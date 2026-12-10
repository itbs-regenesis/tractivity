# Panduan perintah: menjalankan, menguji, dan memeriksa Tractivity

Ditulis untuk pemilik aplikasi, menjelang penyebaran ke server, QA, dan pilot. Semua perintah dijalankan dari **folder proyek**.
Proyek ini memakai **pnpm**, bukan npm: tulis `pnpm ...` di mana pun yang Anda biasa menulis `npm run ...`. Bila `pnpm` ditolak oleh
kebijakan komputer Anda (Windows), pakai `corepack pnpm ...` sebagai gantinya.

## 1. Kerja sehari-hari di komputer sendiri

| Perintah | Fungsi |
|---|---|
| `pnpm install` | Memasang semua paket (sekali, atau setelah `package.json` berubah) |
| `pnpm dev:up` | Menyalakan PostgreSQL pengembangan (Docker) dan `next dev`. Buka http://localhost:3000 |
| `pnpm dev:down` | Mematikan PostgreSQL pengembangan |
| `pnpm dev` | Hanya `next dev` (basis data harus sudah menyala) |
| `pnpm build` | Membangun versi produksi (hasil di `.next`) |
| `pnpm start` | Menjalankan hasil build produksi (setelah `pnpm build`) |
| `pnpm db:migrate` | Menerapkan migrasi basis data |
| `pnpm db:reset` | Membangun ulang basis data lokal dari nol (menghapus isinya) |
| `pnpm db:seed` | Memuat 31 SKU dan pengaturan bawaan |
| `pnpm seed:dummy` / `pnpm purge:dummy` | Memuat atau menghapus data contoh (pengguna, toko, riwayat 90 hari) |
| `pnpm push:keys` | Membuat pasangan kunci notifikasi (VAPID) untuk file `.env` |

Bila halaman terasa lambat 4 sampai 16 detik atau muncul `ECONNREFUSED 5432`: Docker Desktop mati atau kontainer basis data kehilangan
port-nya. Jalankan Docker Desktop, lalu `docker compose -f docker/compose.dev.yml up -d`.

## 2. Pemeriksaan kualitas (yang dipakai sebelum commit)

| Perintah | Fungsi | Lama |
|---|---|---|
| `pnpm lint` | Biome memeriksa gaya dan kesalahan umum seluruh kode | detik |
| `pnpm format` / `pnpm format:check` | Merapikan kode / hanya memeriksa kerapian | detik |
| `pnpm typecheck` | Pemeriksaan tipe TypeScript | puluhan detik |
| `pnpm check:rules` | Pemindai aturan proyek (tanpa em dash, tanpa CDN, tanpa `<select>` bawaan, dan lain-lain) | detik |
| `pnpm test:unit` | Tes unit (logika murni) | sekitar 15 detik |
| `pnpm quality` | Gabungan: check:rules, lint, typecheck, tes unit | sekitar 1 menit |
| `pnpm verify` | `quality` + tes integrasi (Docker) + build produksi. **Jalankan ini sebelum menyebarkan** | 10 sampai 20 menit |

Hook commit menjalankan lint, typecheck, dan tes unit otomatis; jangan dilewati.

## 3. Pengujian

| Perintah | Fungsi |
|---|---|
| `pnpm test:unit` | Tes unit |
| `pnpm test:integration` | Tes integrasi terhadap PostgreSQL asli di Docker (sekitar 1.300 tes, termasuk matriks otorisasi) |
| `pnpm exec vitest run --project integration tests/integration/notifications.test.ts` | Satu berkas integrasi saja |
| `pnpm verify:e2e` | Build, lalu Playwright (ponsel dan desktop) terhadap server produksi lokal dan basis data `tractivity_e2e` |
| `pnpm test:e2e` | Playwright saja (build harus sudah ada dan terbaru) |
| `pnpm exec playwright test tests/e2e/fit.spec.ts --project=desktop` | Satu berkas e2e, satu proyek |
| `pnpm exec playwright test -g "kata di nama tes"` | Tes e2e yang namanya memuat kata itu |
| `pnpm exec playwright show-report` | Membuka laporan HTML hasil putaran terakhir |

Playwright butuh PostgreSQL pengembangan menyala dan port 3100 kosong. Tes e2e menjalankan pemeriksa tabrakan tata letak di 12 ukuran
layar, pemeriksa aksesibilitas (axe) di dua tema, dan tes mode gelap paksa peramban.

## 4. Keamanan dan dependensi

| Perintah | Fungsi |
|---|---|
| `pnpm audit --prod` (atau `pnpm security:audit`) | Kerentanan paket produksi. Padanan `npm audit` |
| `pnpm outdated` | Paket yang punya versi lebih baru |
| `pnpm security:gitleaks` | Mencari rahasia yang tidak sengaja masuk repo (Docker) |
| `pnpm security:semgrep` | Analisis statis kode (Docker) |
| `pnpm security:trivy` | Pemindaian image dan dependensi (Docker) |
| `pnpm security:zap` | Pemindaian dinamis OWASP ZAP terhadap aplikasi yang berjalan (Docker) |
| `pnpm security:schemathesis` | Menguji API terhadap OpenAPI (Docker) |

Hasil pemindai ada di `docs/reports/`, ringkasannya di `docs/reports/SECURITY_REPORT.md`. Semua pemindai di atas **perlu dijalankan ulang
sebelum pilot**, karena kode berubah banyak sejak putaran terakhir (Revisi 4 sampai 7).

Temuan `pnpm audit` yang diketahui dan diterima: dua peringatan tingkat sedang pada `glob` dan `minimatch` di dalam alat build Serwist.
Keduanya hanya berjalan saat `pnpm build` dengan masukan milik kita sendiri, tidak ikut ke server. Peringatan `uuid` pada `exceljs`
sudah ditutup dengan `overrides` di `pnpm-workspace.yaml`.

## 5. Di server (Ubuntu, Docker)

Semua perintah ini dari folder proyek di server. Panduan lengkap: `docs/DEPLOY.md` dan `docs/DEPLOY_CEPAT.md`.

| Perintah | Fungsi |
|---|---|
| `sudo bash docker/ops/install.sh --domain DOMAIN --mode caddy` (atau `--mode tunnel`) | Pemasangan pertama: Docker, `.env` dengan rahasia acak (termasuk kunci notifikasi), tumpukan produksi. Contoh lengkap di `docs/DEPLOY_CEPAT.md` |
| `docker compose --env-file .env -f docker/compose.yml up -d --build` | Menjalankan atau memperbarui tumpukan produksi |
| `bash docker/ops/update.sh --pull` | Memperbarui ke versi terbaru dengan migrasi dan pemeriksaan |
| `bash docker/ops/doctor.sh` | Memeriksa kesehatan: `.env`, layanan, cadangan, kunci notifikasi |
| `bash docker/ops/push-keys.sh --apply` | Menambah kunci notifikasi ke `.env` bila belum ada (instalasi lama), lalu mulai ulang aplikasi |
| `bash docker/ops/backup.sh` | Cadangan sekarang |
| `bash docker/ops/restore-test.sh` | Menguji bahwa cadangan terakhir bisa dipulihkan |
| `docker compose --env-file .env -f docker/compose.yml logs -f app` | Melihat log aplikasi |
| `curl -s https://DOMAIN/api/health` dan `/api/ready` | Aplikasi hidup / siap dan basis data sesuai versi |

Akun dan data awal (lihat `docs/DEPLOY.md`):

| Perintah | Fungsi |
|---|---|
| `pnpm manager:create` | Akun Manager pertama |
| `pnpm pilot:init -- --master "<berkas>.xlsx"` | Memeriksa data nyata pilot (tambahkan `--apply` untuk memuat) |
| `pnpm pilot:update` (`-- --apply`) | Membawa basis data pilot ke Revisi 4 dan seterusnya |
| `pnpm seed:pilot` | Seed 1: pilot dan QA, dengan data contoh bertanda |
| `pnpm seed:production` (`-- --apply`) | Seed 2: naik ke produksi, menghapus semua data contoh. **Rencana dulu tanpa `--apply`** |
| `pnpm user:reset-2fa` | Mengosongkan verifikasi dua langkah sebuah akun |
| `pnpm history:sales -- ... --late-entry` | Memasukkan penjualan sesudah peluncuran yang belum tercatat, hanya menambah. Langkah lengkap: `docs/runbooks/DECEMBER_SALES_IMPORT.md` |

## 6. Lembar QA dan dokumen

| Perintah | Fungsi |
|---|---|
| `pnpm qa:sheet` | Membuat ulang `docs/QA_PILOT_TESTING.xlsx` dan `.md` (120 kasus, area R7 untuk Revisi 6 dan 7) |
| `pnpm docs:openapi` | Membuat ulang `docs/openapi.json` setelah rute API berubah |
| `pnpm registry:generate` | Membuat ulang daftar rute (setelah menambah atau mengubah berkas `route.ts`) |
| `pnpm tools:shots` / `pnpm tools:perf` | Tangkapan layar dan angka kecepatan (bukan lulus atau gagal) |

## 7. Urutan yang disarankan sebelum penyebaran

1. `pnpm install`
2. `pnpm verify` (semua hijau)
3. `pnpm verify:e2e` (semua hijau; satu tes waktu tugas panjang tema bisa goyah bila mesin sibuk, jalankan sendirian bila gagal)
4. `pnpm audit --prod` dan, bila sempat, pemindai di bagian 4
5. Di server: `install.sh` (baru) atau `bash docker/ops/update.sh --pull` (lama), lalu `bash docker/ops/doctor.sh`
6. `pnpm seed:pilot` (QA dan pilot) atau `pnpm seed:production` (produksi)
7. Mulai QA dengan `docs/QA_PILOT_TESTING.xlsx`
