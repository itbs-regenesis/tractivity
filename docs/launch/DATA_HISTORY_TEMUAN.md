# Temuan Data History dan Keputusan Peluncuran Produksi

Disusun 23 November 2026 untuk Andiar Rinanda Agastya (IT Business Support). Sumber: dua berkas di `data/Data History` dan repo Tractivity. Tidak ada data di server yang diubah.

## 1. Ringkasan

Kedua berkas adalah ekspor Google Form. Berkas Dermo Advisor (DA) memuat 53 laporan (41 hari masuk, 12 hari libur atau sakit) untuk 5 BA pada 1 sampai 22 November 2026. Berkas SPV memuat 33 kunjungan toko pada 6 sampai 20 November 2026. Data SPV cukup bersih. Data DA bisa diimpor tetapi **hanya 20 dari 41 hari masuk yang tanpa masalah**, sehingga impornya harus memakai aturan yang jelas dan hasilnya perlu dilaporkan baris demi baris.

## 2. Berkas Dermo Advisor (BA)

| Hal | Temuan |
|---|---|
| Isi per baris | tanggal, nama DA, absen, toko, traffic, disapa, transaksi Uriage, penjualan 14 produk, stok akhir 14 produk, lama stok kosong, aktivitas kompetitor, shift |
| Tidak ada | stok awal, nama dan nomor pelanggan, jam transaksi, harga |
| Produk | hanya 14 dari 31 SKU. 2 produk (Micellar Water Apricot dan Apple 200 ml) tidak punya padanan pasti di master |
| BA | Bobby, Dessy, Ficka, Nino, Sekti. Sekti tidak ada di daftar BA pada berkas master toko tetapi akunnya ada |
| Toko | hanya 5 toko: Central Park, Kota Kasablanka, Pondok Indah Mall 3, AEON Sentul, Grand Indonesia |

Masalah kualitas (rincian per baris ada di `data-history/prep/da_normalisasi.csv`, kolom `flags`):

| Masalah | Jumlah baris | Dampak |
|---|---|---|
| Transaksi Uriage lebih besar dari total unit terjual | 15 | Daftar produk terjual tidak diisi lengkap. Total transaksi 64 tetapi total unit hanya 44, jadi mustahil ada 64 transaksi |
| Stok akhir kosong atau nol untuk semua produk pada hari masuk | 7 | Tidak bisa dibedakan antara stok benar-benar nol dan tidak diisi |
| Tanggal di form berbeda dari tanggal kirim | 27 | BA mengisi laporan susulan |
| Tanggal tertukar bulan dan hari (06-11 dan 07-11 padahal 6 dan 7 November) | 2 | Perlu diperbaiki otomatis |
| Duplikat BA pada tanggal kerja yang sama | 4 baris (2 pasang) | Satu BA tidak boleh punya dua hari kerja pada satu tanggal |
| Sel berisi dua angka ("3, 10", "2, 5", "0, 4") | 2 baris | Ambigu, tidak boleh ditebak |
| Traffic diisi teks, bukan angka | 1 | Disimpan sebagai catatan, angka dikosongkan |
| Libur tetapi toko terisi | 2 | Tetap dihitung libur |
| Baris kosong di ujung berkas | 1 | Diabaikan |

Baris bersih (tanpa masalah) pada hari masuk: **20 dari 41**.

## 3. Berkas SPV

33 kunjungan ke 30 toko. Isinya identik dengan formulir Scorecard Tractivity (6 pertanyaan Ya atau Tidak, foto planogram, promosi, traffic weekday dan weekend, tier, penjualan kompetitor lima merek) ditambah stok 14 SKU. Temuan:

- 16 dari 33 baris memakai nama toko yang perlu konfirmasi pemetaan ke master (lihat `peta_outlet.csv`).
- 1 sel stok berisi dua angka ("0, 3"), tidak diimpor.
- Foto hanya berupa tautan Google Drive (19 foto planogram, 17 foto promosi). Foto tidak dapat diunduh otomatis. Usulan: tautan disimpan di catatan teks scorecard, foto diunggah ulang bila perlu.
- Tidak ada kolom nama SPV. Semua kunjungan akan tercatat atas akun SPV yang ada, yang namanya masih placeholder "John Doe". **Ganti nama SPV sebelum impor** supaya riwayat memuat nama yang benar.
- Tier toko: AA 7, A 22, B 4.

## 4. Keputusan yang sudah Anda ambil

1. Data DA masuk sebagai hari kerja lengkap, stok awal dihitung.
2. Data SPV masuk sebagai Scorecard dan Cek stok toko, foto sebagai tautan.
3. Seluruh QA hanya memakai akun uji, sehingga `seed:production` cukup menghapus data contoh.
4. Anda yang menjalankan perintah di server. Saya menyiapkan skrip dan runbook.

## 5. Penyesuaian yang saya usulkan terhadap keputusan 1

Karena kualitas data DA, impor hari kerja lengkap dibuat dengan aturan konservatif:

| Aturan | Alasan |
|---|---|
| Satu hari kerja per BA per tanggal. Bila ada dua laporan pada tanggal yang sama, laporan terbaru dipakai, yang lama dicatat sebagai digantikan | Batas unik di basis data |
| Penjualan berupa **satu transaksi per hari** berisi semua produk terjual, pelanggan "tidak berkenan" | Data tidak memuat transaksi individual. Jumlah transaksi yang dilaporkan (64) tidak diimpor karena tidak sesuai dengan unit |
| Stok akhir hanya untuk produk yang terpetakan. Stok awal = stok akhir + terjual. Tidak ada angka karangan untuk 17 SKU lain | Tidak membuat data palsu |
| Baris dengan stok akhir kosong atau nol semua tidak diberi hitungan stok sama sekali | Tidak bisa dipastikan nol atau tidak diisi |
| Sel ambigu dilewati dan dilaporkan | Tidak ditebak |
| Libur atau sakit menjadi Hari libur BA | Agar target proporsional wajar |
| Semua baris impor diberi penanda di Log audit (batch, berkas, nomor baris) dan memakai pengenal tetap sehingga impor bisa diulang tanpa data ganda | Dapat ditelusuri dan aman |

Akibat yang perlu Manager ketahui: **KPI Jumlah transaksi dan Unit per transaksi tidak bermakna untuk 1 sampai 22 November.** Saran: KPI dan target baru berlaku mulai tanggal peluncuran, sehingga history muncul di Penjualan, Ringkasan, dan Wawasan sebagai referensi tanpa memengaruhi Capaian.

## 6. Yang perlu Anda konfirmasi (sebelum impor dijalankan)

Isi kolom `keputusan_anda` pada tiga berkas di `data-history/prep/` untuk baris berkeyakinan CONFIRM. Bila dibiarkan kosong, baris CONFIRM tidak diimpor dan masuk laporan.

| Berkas | Yang dikonfirmasi |
|---|---|
| `peta_outlet.csv` | 16 nama toko, antara lain "Puri Indah Mall" (GUARD HERO PURI INDAH MALL atau PIM 2?), "Pondok Indah Mall 1", "BxChange Bintaro", "Living world Alam Sutera", "Summarecon Mall Serpong", PVJ, Paskal |
| `peta_ba.csv` | Ficka = syafika.yahya? Sekti = sekti? |
| `peta_produk.csv` | Micellar Apricot dan Apple, serta Depiderm serum = Depiderm Booster Serum |

## 7. Hal peluncuran yang perlu diputuskan

1. **Akun BA sebelum Desember.** BA baru memakai aplikasi awal Desember. Selama akun BA aktif tetapi tidak membuka hari, SPV dan Manager akan menerima notifikasi "BA belum mulai kerja" dan tanda "Hari belum ditutup" setiap hari. Usulan: BA yang belum dipakai dinonaktifkan sampai tanggal mulai, atau Claude Code mengecek apakah ada cara menunda. Lima BA pada history tetap harus ada sebagai data.
2. **Notifikasi dari data history.** Impor tidak boleh mengirim notifikasi ke siapa pun. Tanda anomali untuk tanggal sebelum peluncuran ditandai Abaikan dengan catatan "history".
3. **Tanggal peluncuran.** Usulan: 23 November 2026 untuk SPV dan Manager, 1 Desember 2026 untuk BA.
4. **KPI dan target.** Manager menetapkan KPI sebelum BA mulai, kalau tidak halaman Performa BA kosong.
5. **Nama SPV.** Ganti "John Doe" di halaman Pengguna sebelum impor.
6. **Cadangan.** Cadangan penuh dan salinan di luar server sebelum `seed:production` dan sebelum impor. Cadangan itu adalah satu-satunya cara kembali.

## 8. Urutan peluncuran (ringkas)

1. Konfirmasi tiga berkas pemetaan dan ganti nama SPV.
2. Claude Code membuat skrip impor, uji, dan runbook (`PROMPT_LAUNCH_PRODUCTION.md`).
3. Di server: cadangan, `update.sh`, `seed:production` (rencana lalu terapkan), impor history (dry-run lalu terapkan), `doctor.sh`.
4. Manager dan SPV memeriksa angka bersama daftar periksa.
5. Bagikan akses ke Manager dan SPV. Akses BA dibuka awal Desember.
