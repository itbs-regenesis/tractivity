# Audit repo (Tahap 0)

Tanggal audit: 26 Oktober 2026. Dasar audit: commit `838fe3d` (fase 6 dari spesifikasi lama).

## Ringkasan

Repo berisi aplikasi PWA penjualan dan stok (sekitar 25.000 baris di `src/`) yang dibangun dari
prompt versi lama: buku besar stok, mesin promo, order, retur, persetujuan, target omzet rupiah,
analitik stok dan notifikasi. Produk yang diminta sekarang berbeda: mengukur produktivitas BA
(unit terjual, transaksi, hari aktif) terhadap target KPI. Jadi **kerangka teknis dipertahankan**
dan **seluruh domain bisnis diganti**.

## Tumpukan teknologi: dipertahankan

Tumpukan lama sehat dan sesuai kebutuhan, jadi tidak diganti (alasan di `DECISIONS.md`, D1).

| Bagian | Versi | Catatan |
|---|---|---|
| Next.js (App Router, `output: standalone`) + React | 16.4 / 19.3 | `proxy.ts` untuk CSP bernonce |
| TypeScript | 6.0.3 | tipe ketat |
| PostgreSQL + Drizzle ORM + postgres.js | 18 / 0.45 | migrasi SQL, peran `tractivity_app` dan `tractivity_migrator` |
| Zod | 4.x | skema API menjadi sumber OpenAPI |
| Tailwind 4 + Radix (shadcn) | 4.3 | token desain di `src/styles/tokens.css` |
| Serwist (`@serwist/turbopack`) | 9.5 | service worker tanpa cache halaman berautentikasi |
| Biome, Vitest 5, Playwright, Testcontainers, fast-check | | pre-commit menjalankan lint, typecheck, tes unit |
| `@node-rs/argon2`, pino, exceljs | | argon2id, log terstruktur, ekspor dan baca XLSX |

## Dipakai ulang tanpa perubahan besar

- `src/server/http/` (pembungkus rute: CSRF, batas laju, validasi Zod, pemetaan galat, kursor, OpenAPI).
  Perubahan: izin akses berbasis daftar peran (`MANAGER`, `SPV`, `BA`) menggantikan `sales|spv`.
- `src/server/auth/` (sesi token buram ber-hash, argon2id, penguncian login). Ditambah TOTP.
- `src/server/audit/`, `src/server/config.ts`, `src/server/logger.ts`, `src/server/security/csp.ts`,
  `src/proxy.ts`, `src/instrumentation.ts`, `src/server/db/{client,ids,errors,migrate,migration-status}.ts`.
- `src/domain/{dates,csv,password}.ts` (batas hari Asia/Jakarta, parser CSV, kebijakan sandi).
- `src/lib/{format,api-client,use-async,utils,theme,brand}.ts`, `src/components/ui/*`,
  `src/components/states/*`, kerangka aplikasi (`app-shell`), halaman login, PWA (`sw.ts`,
  `manifest.ts`, ikon, halaman offline), `styles/`.
- Perkakas: `scripts/{db-migrate,db-reset,check-rules,gen-openapi,dev-up,start-standalone}`,
  `docker/compose.dev.yml`, `docker/db/init/*`, konfigurasi Biome/Vitest/Playwright.
- Pola tes: Testcontainers PostgreSQL, helper pemanggil rute, fixture e2e yang gagal pada
  permintaan ke origin asing.

## Dibuang (dihapus dari repo, bukan disembunyikan)

| Area | Isi yang dibuang |
|---|---|
| Skema | `outlet_prices`, `products.base_price`, `stock_movements`, `stock_balances`, `stock_opening_*`, `sales_orders`, `sales_order_lines`, `order_promotions`, `promotions*`, `requests*`, `notifications`, `push_subscriptions`, `outlet_sessions`, `receipt_counters`, `sales_targets`, tabel fakta harian |
| Domain | `ledger`, `money`, `receipt`, `returns`, `sale-rules`, `promo/*`, `targets` (omzet), `analytics` (stok, sell-through) |
| Layanan | buku besar, stok, penjualan harga, promo, permintaan dan persetujuan, retur, notifikasi, harga outlet, target omzet, analitik stok |
| API | `/stock`, `/sales`, `/requests`, `/promotions`, `/outlet-prices`, `/notifications`, `/targets` (lama), `/analytics/*` (lama), `/home` (lama) |
| UI | keranjang jual, stok per outlet, permintaan, persetujuan, promo, harga, laporan bulanan lama |
| Seed dan skrip | seed demo promo, riwayat 60 hari, dataset beban, `db-reconcile`, `perf-*` |
| Dokumen | `PLAN`, `PROMO_ENGINE`, `DATA_MODEL`, `EDGE_CASES`, `PERFORMANCE`, laporan fase 0 sampai 6, ADR 0004, 0007, 0008, spesifikasi lama |
| Migrasi | tujuh migrasi lama diganti satu set baru yang bersih (belum ada data produksi) |

## Titik sambung yang disiapkan untuk nanti

`sale_items.serial`, `products.barcode_ean`, `products.serial_unique` dan antarmuka
`SaleVerifier` (satu implementasi agregat) ada di skema dan domain, tanpa UI scan.

## Risiko yang ditemukan saat audit

1. Docker Desktop tidak berjalan di awal sesi; tes integrasi dan basis data pengembangan
   memerlukannya. Dinyalakan di awal pekerjaan.
2. `light-dark()` pada `tokens.css` membutuhkan Chrome 123 ke atas. Tablet BA memakai Chrome dengan
   versi tidak diketahui, jadi token diubah ke `prefers-color-scheme` biasa (D6).
3. `Permissions-Policy` masih mengizinkan kamera untuk pemindai barcode yang tidak dibangun lagi.
   Diubah menjadi menolak semua.
4. `uriage_products_seed.csv` dan PDF daftar harga belum ada di git. CSV menjadi sumber seed
   31 SKU; PDF tidak dipakai (harga transaksi sengaja dibuang) dan tidak di-commit.
