# Progres

Satu paragraf per tahap, ditulis di akhir tahap setelah typecheck, lint dan tes lulus.

## Tahap 0, audit repo

Repo lama (aplikasi penjualan dan stok) diaudit; hasilnya di `docs/AUDIT_REPO.md`. Kerangka teknis
(Next.js, Drizzle, auth, pembungkus API, PWA, UI dasar, perkakas tes) dipertahankan; seluruh domain
penjualan, stok, promo, permintaan dan target omzet dibuang. Spesifikasi baru disimpan apa adanya
di `docs/SPEC.md`, keputusan awal di `docs/DECISIONS.md`.
