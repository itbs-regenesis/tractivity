# Baseline Revisi 1 (sebelum perubahan apa pun)

Diambil 28 Oktober 2026 dari build produksi pada commit `65288eb`, basis data e2e berisi data contoh
21 hari. CPU diperlambat 4 kali lewat CDP, cache dimatikan, service worker diblokir. Angka mentah:
`baseline-metrics.json` dan `baseline-sticky.json`. Alat: `pnpm tools:perf`, `pnpm tools:shots`
(`tests/tools`). Tangkapan layar: `docs/revisi-1/sebelum/` (8 viewport, terang dan gelap, 21 halaman,
JPEG; versi `.penuh` untuk 390x844 dan 1280x800).

## Hasil uji

| Pemeriksaan | Hasil |
|---|---|
| `pnpm verify` | lulus: 294 tes unit, 783 tes integrasi, build produksi |
| Seluruh e2e | lulus: 93 lulus, 1 dilewati sengaja (dua kali berturut-turut pada commit sebelumnya) |

## Ukuran JavaScript dan kecepatan

| | BA (390x844, telepon) | Dasbor (1280x800, tablet lanskap) |
|---|---|---|
| JavaScript terkirim sampai selesai dimuat | **200.060 byte (195 KB)** | 203.624 byte (199 KB) |
| Total terkirim sampai jaringan diam | 257.384 byte | 252.464 byte |
| Peristiwa `load` | 748 ms | 1.024 ms |
| Judul halaman terlihat | 1.480 ms | 1.194 ms |
| LCP | tidak dilaporkan (halaman tanpa gambar atau blok teks besar) | 800 ms |
| CLS | 0 | 0 |
| Long task saat muat | 4 (450 ms, terpanjang 198 ms) | 2 (371 ms, terpanjang 232 ms) |
| Interaksi terlambat (mirip INP) | 40 ms | **320 ms** |
| Long task total saat berpindah halaman | 5 | **19** |

Batas Revisi 1: JavaScript awal halaman BA tidak boleh lebih dari 230.069 byte (baseline + 15 persen).
Kolom dasbor memburuk saat berpindah halaman (Capaian: 7 long task, 798 ms; Ringkasan: 6 long task,
538 ms) dan menjadi pembanding bagi Tahap 2 dan 4.

## Elemen yang menempel (ponsel 390x844)

| Halaman | Elemen menempel | Tinggi total | Porsi layar |
|---|---|---|---|
| Hari Ini, Performa, Riwayat | topbar 56 px, navigasi bawah 65 px | 121 px | 14% |
| Jual | topbar 56, tombol aksi 81, navigasi 65 | 202 px | 24% |
| Stok awal | topbar 56, judul range 36 (satu pada satu waktu), tombol aksi 105, navigasi 65 | sekitar 262 px | sekitar 31% (angka 78% di berkas JSON menjumlahkan semua judul range yang menempel bergantian) |
| **Ringkasan dan Penjualan (dasbor)** | topbar 56, **panel filter 353**, navigasi 79 | 488 px | **58%** |
| Capaian, Perlu dilihat, Verifikasi | topbar 56, navigasi 79 | 135 px | 16% |

Panel filter yang menempel memakai 42 persen tinggi layar ponsel sendiri: ini masalah poin 2 pemilik.

## Inventaris pemakaian dialog, sheet dan penempelan

- `window.confirm`, `alert`, `prompt`: **tidak ada** (pencarian di `src/`). Konfirmasi buatan sendiri:
  dialog tutup hari kerja (`close-screen`), dialog void (`history-screen`, `sales-screen`), dialog di
  `kpi-screen`, `master-screen`, `users-screen`, `csv-import`.
- Sheet dan dialog dipakai di: `bottom-nav` (Lainnya), `sync-badge`, `sell-screen` (isi transaksi),
  `close-screen`, `history-screen`, `csv-import`, `kpi-screen`, `master-screen`, `sales-screen`,
  `users-screen`. Tidak ada sistem toast dan tidak ada popover.
- `position: sticky` atau `fixed` di luar kit UI: `top-bar` (sticky), `bottom-nav` (fixed),
  `dash-shell` sidebar (sticky, hanya layar lebar), `sticky-action` (fixed, tombol aksi BA),
  `count-list` judul range (sticky), `filter-bar` (sticky, panel filter dasbor).
- `backdrop-blur` dipakai di `top-bar`, `sticky-action`, `count-list`, `filter-bar`: dihapus di
  Tahap 2 (aturan performa).

## Bug stok awal 0

Sebelum menulis perbaikan, tes ditulis lebih dulu. Hasil di sisi server: tes unit
(`checkStockCount`, aturan anomali dengan 0) dan tes integrasi (buka hari dengan campuran 0, semua 0,
tutup dengan 0, stok akhir 0 menjadi saran pembukaan berikutnya, koreksi menjadi 0 oleh BA dan
Manager, negatif dan pecahan tetap ditolak) **semuanya lulus pada kode lama**, jadi server menerima 0
dengan benar. Akar masalah ada di sisi antarmuka; lihat Tahap 1 di `docs/PROGRESS.md`.
