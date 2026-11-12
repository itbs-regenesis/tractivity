# Laporan Revisi 6: wawasan dasbor dan responsivitas semua peran

Tanggal 12 November 2026. Keputusan D142 sampai D145 (`docs/DECISIONS.md`). Ditulis untuk pemilik aplikasi.

## 1. Kesimpulan

Dasbor SPV, Manager, dan Superadmin kini punya halaman **Wawasan** dan panel tren scorecard di Ringkasan. Tata letak diperiksa
ulang untuk keempat peran di 12 ukuran layar, dan temuan nyata diperbaiki. Sesuai keputusan Anda: peringatan tetap hanya di
aplikasi, mode pemeliharaan tetap lewat server.

## 2. Jawaban: untuk apa ringkasan bulanan satu halaman?

Lembar cetak satu halaman per wilayah atau toko untuk rapat dengan Guardian atau manajemen: capaian KPI, skor scorecard,
traffic, dan kesehatan stok dalam satu kertas, sehingga tidak perlu menggabungkan beberapa ekspor. Itu hanya kemasan data
yang sudah ada, jadi **belum dibuat** (D145); bahan-bahannya sudah ada di Wawasan. Katakan bila rapat Anda memerlukannya.

## 3. Yang ditambahkan

| Bagian | Isi |
|---|---|
| Halaman Wawasan (`/dasbor/wawasan`) | Tren skor scorecard (garis, dengan wilayah pembanding), skor per wilayah, pertanyaan paling sering gagal, toko dari skor terendah dengan selisih, kompetitor menurut merek, jenis, dan bulan, corong traffic, kesehatan kunjungan |
| API | `GET /api/v1/insights` (staf saja, baca-saja, tanpa tabel baru) |
| Ringkasan | Panel skor scorecard enam bulan dengan tautan ke Wawasan |
| Tren maksimal | Dari batang per bulan menjadi grafik garis 3 sampai 24 bulan, per wilayah, dengan tabel tersembunyi untuk pembaca layar |

## 4. Responsivitas

Pemeriksa tabrakan (tidak ada kontrol saling menimpa, teks terpotong atau meluap, atau halaman bergulir ke samping) kini
berjalan di 320, 360, 390, 412, 600, 768, 800, 1024, 1280, 1366, 1440, dan 1920 px untuk BA, Manager, SPV, dan Superadmin.
Tes baru memeriksa dialog dan ukuran sasaran sentuh.

| Temuan | Perbaikan |
|---|---|
| Angka kartu ringkasan meluap di kartu sempit (10.549, v24.19.0) | Angka lebih kecil di ponsel dan membungkus bila perlu; kisi kartu Wawasan menyesuaikan lebar |
| Tab 39 px, tombol segmen 36 px, tombol halaman 40 px | 44 px |
| Tag kompetitor BA 44 px | 48 px |

Dialog (pengiriman atau pemindahan, pertanyaan scorecard) muat di semua enam ukuran uji tanpa perubahan.

## 5. Pengujian

| Lapisan | Hasil |
|---|---|
| Lint, tipe, pemindai aturan | Bersih |
| Unit | 481 lulus |
| Integrasi | Dua berkas yang menyentuh perubahan dijalankan: tes baru Wawasan (2 lulus) dan matriks otorisasi (955 lulus, ikut mencakup rute baru). Seluruh suite integrasi tidak diulang |
| Playwright, putaran penuh | 333 lulus, 57 dilewati, 4 gagal, 1 goyah. Dua kegagalan (tes toast koneksi dan alur stok SPV di ponsel) lulus bila dijalankan sendiri; satu (warna radio) membaca warna di tengah transisi dan tesnya kini menunggu sampai tenang (lulus); satu lagi `theme.spec` "a slow phone does not freeze" |

**Masih gagal**: `theme.spec` "a slow phone does not freeze" (tugas panjang saat tema berganti, CPU diperlambat), gagal di ponsel dan desktop
pada putaran penuh, seperti sebelum Revisi 6. Belum diukur di mesin yang tenang; belum dibuktikan tidak terkait perubahan huruf atau bilah gulir.
Setelah putaran penuh saya hanya menambah teks bantuan dan mengubah satu tes; aplikasi tidak dibangun ulang sesudahnya.

## 6. Belum dilakukan

Tablet sungguhan (hanya diukur di peramban dengan ukuran layar), server Ubuntu, CI GitHub, pemindai keamanan ulang, uji beban.
