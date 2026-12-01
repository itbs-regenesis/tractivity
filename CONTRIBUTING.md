# Panduan kontribusi

Dokumen ini menjelaskan cara bekerja di repositori Tractivity. Aturan produk (peran, aturan bisnis,
hal yang tidak boleh dibangun) tetap bersumber dari [`CLAUDE.md`](CLAUDE.md) dan
[`docs/SPEC.md`](docs/SPEC.md); bila kode atau tes berbeda dari keduanya, spesifikasi yang benar.

## Menyiapkan lingkungan

Prasyarat: Node.js 24, pnpm 12 (`corepack enable`), Docker. Langkahnya ada di
[`README.md`](README.md#memulai-pengembangan). Salin `.env.example` menjadi `.env` untuk pengembangan;
`.env` tidak pernah di-commit.

## Alur kerja

1. Buat cabang dari `main`: `feat/…`, `fix/…`, `docs/…`, `chore/…`, atau `test/…`.
2. Kerjakan satu perubahan logis per commit. Pesan commit mengikuti
   [Conventional Commits](https://www.conventionalcommits.org/) dalam bahasa Inggris:
   `feat(scorecard): add the question editor`.
3. Jalankan `pnpm quality` sebelum commit. Hook pra-commit menjalankan lint, tipe, dan tes unit dan
   **tidak boleh dilewati**.
4. Sebelum permintaan tarik (PR), jalankan `pnpm verify` (tes integrasi memerlukan Docker) dan, bila
   menyentuh tampilan, `pnpm verify:e2e`.
5. Buka PR ke `main` dengan templat yang tersedia. Satu peninjau menyetujui sebelum digabung.

## Aturan kode

- Lapisan di `src/`: `domain` (logika murni, tanpa kerangka kerja dan I/O) → `server` (layanan,
  transaksi, kebijakan) → `app/api/v1` (rute tipis, tanpa logika bisnis) → komponen. Logika bisnis tidak
  boleh ada di penangan rute atau hanya di UI; otorisasi selalu di server.
- Setiap penulisan melewati layanan di dalam transaksi basis data dan menulis catatan audit.
- Teks yang dilihat pengguna berbahasa Indonesia dan berasal dari `src/lib/i18n/`. BA disapa dengan
  "kamu", dasbor dengan "Anda". Kode, komentar, dan commit berbahasa Inggris.
- Tanpa tanda pisah panjang (em dash) di berkas mana pun; pakai koma, titik dua, atau tanda kurung.
- Tanpa CDN, font pihak ketiga, analitik, atau layanan luar. Font disajikan dari `public/fonts`.
- Elemen `<select>` dan input tanggal bawaan peramban dilarang: pakai `Dropdown` dan `DateField`.
- Target sentuh minimal 48 px (dasbor 44 px), kontras WCAG AA di kedua tema, setiap daftar punya
  keadaan memuat, kosong, dan galat.
- Pemindai `pnpm check:rules` menegakkan sebagian besar aturan di atas secara otomatis.

## Basis data

- Ubah skema di `src/server/db/schema`, lalu `pnpm db:generate`. Migrasi tulisan tangan memakai
  `pnpm db:generate --custom`. Tabel catatan (penjualan, audit, scorecard) bersifat hanya-tambah: hak
  akses dan pemicu di migrasi yang menegakkannya.
- Jangan mengedit migrasi yang sudah dipasang di server; tambahkan migrasi baru.
- SQL mentah pada klien bersama tidak menerima `Date` atau objek; kirim teks ISO dengan cast atau
  pakai Drizzle.

## Tes

| Lapisan | Perintah | Isi |
|---|---|---|
| Unit | `pnpm test:unit` | Logika murni di `src/domain` dan pembantu di `src/lib` |
| Integrasi | `pnpm test:integration` | PostgreSQL sungguhan (Testcontainers); termasuk matriks otorisasi tiap rute |
| Ujung ke ujung | `pnpm test:e2e` | Playwright pada ponsel dan desktop terhadap build produksi |

Perubahan perilaku memerlukan tes. Menambah rute memerlukan `pnpm registry:generate` dan
`pnpm docs:openapi` (tes unit memeriksa keduanya mutakhir).

## Yang tidak boleh di-commit

Rahasia, berkas `.env`, kata sandi dan daftar akun, berkas Excel dan PDF pemilik, cadangan basis data,
data nyata, serta keluaran build dan tes. `.gitignore` menutup sebagian besar; pemindai gitleaks
berjalan di CI. Bila ragu, jangan di-commit.

## Versi dan rilis

Perubahan yang terlihat pengguna ditulis di bagian `## [Belum dirilis]` di [`CHANGELOG.md`](CHANGELOG.md) dalam commit yang sama.
Merilis (nomor versi, catatan rilis, tag `vX.Y.Z`, GitHub Release, memasang ke server) mengikuti
[`docs/RELEASING.md`](docs/RELEASING.md). Tag rilis tidak pernah dipindah atau dihapus.

## Mendokumentasikan keputusan

Hal yang tidak ditentukan spesifikasi diputuskan dengan opsi paling konservatif dan sederhana, lalu
dicatat di [`docs/DECISIONS.md`](docs/DECISIONS.md): keputusan, alasan, cara mengubahnya. Perubahan
yang terlihat pengguna dicatat di [`CHANGELOG.md`](CHANGELOG.md).
