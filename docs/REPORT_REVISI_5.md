# Laporan Revisi 5: koreksi peninjauan dan alat kerja SPV

Tanggal 12 November 2026. Keputusan D137 sampai D141 (`docs/DECISIONS.md`). Ditulis untuk pemilik aplikasi.

## 1. Kesimpulan

Semua koreksi tampilan dari tangkapan layar Anda sudah dikerjakan, dua seed data tersedia, dan semua rekomendasi yang Anda
setujui dibuat, kecuali dua bagian yang dijelaskan di bagian 4. Stok toko dan Stok realtime tetap dua menu, sesuai keputusan Anda.
Belum diuji: server Ubuntu, CI GitHub, tablet sungguhan, pemindai keamanan ulang, uji beban.

## 2. Koreksi tampilan

| Temuan Anda | Penyebab | Perbaikan |
|---|---|---|
| Kolom tabel saling menimpa (Dicatat dan Versi) | Sel berisi teks yang tidak boleh patah, tetapi tabel mengukur lebarnya terlalu sempit (`display: grid` bertanda nowrap) | `w-max` pada tiga sel serupa (Traffic, Hari kerja, Stok toko). Nama panjang di kolom pertama kini patah di dalam sel. Tes mengukur semua sel di tiga tabel pada lebar 600 dan 1280 px; tes itu menangkap satu kasus lagi (nama toko panjang) yang ikut diperbaiki |
| Nomor pertanyaan scorecard 10, 20, 30 | Yang ditampilkan nomor simpan | Kolom **No** 1, 2, 3; di formulir menjadi **Nomor urut** (posisi); nomor simpan dihitung dari posisi |
| Pilihan hitam | Daftar bawaan peramban (`datalist`) pada Bagian | Dropdown aplikasi dengan "Bagian baru...". Tanda di radio dan kotak centang juga diganti putih di atas hijau |
| "Transaksi Uriage dari catatan penjualanmu" di BA | | Kartu pertama di layar Traffic |
| Tabel di dalam pembungkus punya scrollbar sendiri | | Gulir vertikal di dalam kotak tabel (maks. 70 persen tinggi layar) dengan kepala tabel yang menempel |

Pencarian pola serupa: semua sel bertanda nowrap dan semua `datalist` di kode sudah diperiksa; tidak ada sisa.

## 3. Dua seed data

| Perintah | Untuk | Isi |
|---|---|---|
| `pnpm seed:pilot` | Pilot dan QA | `pilot:update` (SPV Sigit Purnomo, BA Sekti, Manager Dominico Adityo, Superadmin, tiga akun uji, wilayah dan toko uji) lalu `seed:qa` (enam hari kerja, penjualan, traffic dengan catatan dan tag, kunjungan stok, scorecard, satu pengiriman dan satu pemindahan). Semua bahan uji bertanda data contoh |
| `pnpm seed:production` | Naik ke produksi | Menghapus semua data contoh, memastikan data dasar (31 SKU, pertanyaan scorecard, kelas klasifikasi), memeriksa ada Manager dan Superadmin aktif dan tidak ada baris contoh tersisa. Rencana dulu tanpa `--apply` |

Keduanya idempoten. Rencana (tanpa `--apply`) kedua seed sudah saya jalankan pada basis data pengembangan dan berjalan benar (akun nyata tertinggal, data contoh terhitung). `--apply` pada `seed:production` belum saya jalankan di basis data mana pun, karena akan menghapus data contoh di sana; penghapusannya sendiri sudah diuji oleh tes purge. Jalankan rencananya dulu di server Anda.

## 4. Rekomendasi tambahan

| # | Rekomendasi | Status |
|---|---|---|
| 1 | Catat pengiriman dan pemindahan stok | **Selesai** (D139): dialog di Stok realtime, riwayat, tombol dari saran pemindahan, stok realtime ikut berubah, hanya-tambah, diaudit |
| 2 | Peringatan otomatis | **Sebagian** (D140): peringatan di halaman **Kunjungan toko** (habis, stok 14 hari, scorecard 30 hari). **Belum** ada kiriman WhatsApp atau surel: butuh layanan pihak ketiga, melanggar aturan produk kecuali Anda memutuskan lain |
| 3 | Jadwal kunjungan SPV | **Selesai**: halaman Kunjungan toko, diurutkan menurut jumlah peringatan lalu kelas toko |
| 4 | Tren scorecard | **Selesai**: panel di Scorecard, skor rata-rata per bulan menurut filter wilayah dan outlet. Berupa batang per bulan, bukan grafik garis |
| 5 | Ekspor scorecard dan klasifikasi | **Selesai** (D141): Scorecard, Pengiriman dan pemindahan, Stok realtime, Klasifikasi. Ringkasan bulanan satu halaman untuk dicetak **belum** dibuat |
| 6 | Unduh cadangan dan mode pemeliharaan | Unduh cadangan **selesai** (Superadmin, tercatat di log audit, folder dipasang baca-saja di Compose). Mode pemeliharaan dari layar **belum**: ia harus dibaca sebelum basis data, jadi tetap `MAINTENANCE=on` di server |
| 7 | Kompetitor sebagai data | **Selesai** (D138): tag merek dan jenis yang diketuk BA, ikut tiap versi, tampil di dasbor dan ekspor. Penghitungan per bulan masih lewat ekspor, belum ada grafik |

## 5. Pengujian

| Lapisan | Hasil |
|---|---|
| Lint, tipe, pemindai aturan | Bersih |
| Unit | 481 lulus |
| Integrasi | 1.233 lulus (21 berkas) |
| Playwright, putaran penuh | 305 lulus, 27 dilewati, 3 gagal pada putaran itu: satu kasus nama panjang (diperbaiki, tes lulus), satu tes kalender (balapan waktu muat, tes dibuat menunggu halaman tenang, 13 tes kontrol lulus), dan satu tes waktu ganti tema (lihat di bawah). Setelah perbaikan hanya tes terkait yang dijalankan ulang (revisi 5, kontrol, tata letak: 54 dan 13 lulus); putaran penuh tidak diulang |

**Masih gagal**: `theme.spec` "a slow phone does not freeze" (tugas panjang saat tema berganti, CPU diperlambat 4 kali; hasil 98 sampai 174 ms,
batas median 100 ms). Gagal di ponsel pada putaran penuh dan flaky di desktop, juga sebelum perubahan Revisi 5. Tes ini peka beban mesin;
saya belum mengukurnya di mesin yang tenang dan belum membuktikan bahwa perubahan huruf atau bilah gulir tidak menambah biayanya.

## 6. Langkah Anda

1. Coba lokal; periksa tampilan yang Anda koreksi.
2. `pnpm seed:production` (rencana) pada salinan data produksi sebelum dipakai sungguhan.
3. Di server: `docker/ops/update.sh --pull` (menjalankan migrasi 0006), lalu `seed:pilot` untuk pilot, atau `seed:production` untuk produksi.
4. Putuskan soal riwayat Git sebelum `git push` (peringatan di laporan Revisi 4).
