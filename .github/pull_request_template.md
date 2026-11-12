## Ringkasan

<!-- Apa yang berubah dan mengapa, dalam beberapa kalimat. Tautkan keputusan (Dxxx) bila ada. -->

## Jenis perubahan

- [ ] Fitur
- [ ] Perbaikan
- [ ] Dokumentasi
- [ ] Perawatan (dependensi, CI, perkakas)

## Daftar periksa

- [ ] `pnpm quality` lulus; `pnpm verify` lulus bila menyentuh server atau basis data
- [ ] `pnpm verify:e2e` lulus bila menyentuh tampilan
- [ ] Ada tes untuk perilaku baru atau yang diperbaiki
- [ ] Rute baru: `pnpm registry:generate` dan `pnpm docs:openapi` dijalankan; otorisasi per peran dipikirkan
- [ ] Migrasi baru (bila ada) tidak mengubah migrasi lama dan menjaga tabel hanya-tambah
- [ ] Teks pengguna dalam bahasa Indonesia dari `src/lib/i18n`; tanpa tanda pisah panjang
- [ ] Tidak ada rahasia, data nyata, berkas Excel/PDF, atau keluaran build yang ikut
- [ ] Keputusan baru dicatat di `docs/DECISIONS.md`; `CHANGELOG.md` diperbarui

## Cara menguji

<!-- Langkah untuk peninjau, dan hal yang belum diuji. -->
