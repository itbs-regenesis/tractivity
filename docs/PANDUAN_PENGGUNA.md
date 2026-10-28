# Panduan pengguna Retail Tracker

Dua halaman, masing-masing muat dicetak satu lembar A4: halaman 1 untuk BA, halaman 2 untuk
Manager dan SPV.

---

## Halaman 1. Untuk BA

### Sebelum mulai
- Atasan memberimu **nama pengguna** dan **kata sandi sementara**. Saat masuk pertama kali kamu
  diminta membuat kata sandi baru (minimal 10 karakter). Jangan beri tahu siapa pun.
- Buka alamat aplikasi di Chrome, lalu pilih menu titik tiga, **Tambahkan ke layar utama**. Setelah
  itu aplikasi terbuka seperti aplikasi biasa.

### Satu hari kerja
1. **Mulai hari kerja.** Di layar *Hari Ini* ketuk **Mulai hari kerja**. Pilih outlet tempatmu
   bertugas (outlet yang sudah dipakai BA lain hari ini tidak bisa dipilih), lalu **Hitung stok
   awal**.
2. **Hitung stok awal.** Hitung isi rak dan laci, produk demi produk (31 produk, dikelompokkan per
   range). Angka awal diambil dari stok akhir terakhir di outlet itu: ubah kalau berbeda. Tombol
   **Sama seperti kemarin** mengembalikan angka itu, **Isi sisanya 0** mengisi produk yang belum
   kamu hitung dengan 0. Kalau semua produk sudah terisi, ketuk **Mulai hari kerja**.
3. **Catat setiap pembelian pelanggan.** Ketuk **Catat penjualan**. Ketuk produk yang dibeli (atau
   tombol **+**), atur jumlahnya dengan **+** dan **-** atau ketik angkanya (paling banyak 50 per
   produk), lalu **Simpan transaksi**. Satu pelanggan satu transaksi. Jam tercatat otomatis.
4. **Salah catat?** Tepat setelah menyimpan ada tombol **Batalkan**, aktif **5 menit** dan tanpa
   alasan. Setelah itu, di hari yang sama: menu **Riwayat**, ketuk harinya, ketuk **Batalkan** pada
   transaksinya dan tulis alasannya. Transaksi tidak pernah dihapus, hanya ditandai batal.
5. **Selesai hari kerja.** Ketuk **Selesai hari kerja** di layar *Hari Ini*. Hitung stok yang
   tersisa, mulai dari kosong (hitungan yang jujur): produk yang tidak ada isinya ketuk **Isi sisanya
   0**. Konfirmasi dengan **Ya, tutup hari kerja**. Setelah ditutup, penjualan tidak bisa
   ditambah lagi. Kalau ada yang terlewat, hubungi Manager.

### Performa saya
Menu **Performa** menampilkan kartu **Hari ini**, **Minggu ini** dan **Bulan ini**: capaian,
target, persen, dan status: **Perlu dikejar** (merah), **Hampir** (kuning), **Tercapai** (hijau),
ditambah **Skor gabungan**. Kamu hanya melihat angkamu sendiri.

### Tidak ada sinyal?
Tetap catat seperti biasa. Data tersimpan di tablet dan terkirim sendiri begitu ada sinyal.
Lihat ikon di pojok atas:
- **Semua tersimpan**: semuanya sudah aman di server.
- **Offline, N menunggu terkirim**: tunggu sinyal. **Jangan keluar akun dan jangan hapus data
  Chrome** sebelum ini berubah menjadi *Semua tersimpan*.
- **N gagal dikirim**: ketuk ikonnya, baca alasannya, pilih **Kirim ulang**, atau hubungi atasan.

### Bantuan
- Lupa kata sandi: hubungi SPV atau Manager, mereka membuatkan kata sandi sementara.
- Menu **Akun**: ganti kata sandi dan lihat perangkat yang sedang masuk (ketuk **Keluarkan** pada
  perangkat yang tidak lagi kamu pakai).
- Satu BA satu outlet per hari. Kalau outlet yang kamu butuhkan tertulis "Dipakai BA lain hari ini",
  hubungi atasan.

---

## Halaman 2. Untuk Manager dan SPV

### Masuk
Nama pengguna dan kata sandi, lalu **6 angka dari aplikasi autentikator** (atau satu kode pemulihan
bila ponsel hilang). Akun baru diminta mengganti kata sandi dan mendaftarkan 2FA. **Simpan 8 kode
pemulihan** di tempat aman.

### Siapa boleh apa
| | Manager | SPV |
|---|---|---|
| Melihat semua dasbor, mengekspor | ya | ya |
| Menandai "Perlu dilihat" sebagai dilihat atau diabaikan | ya | ya |
| Melihat hasil verifikasi Guardian | ya | ya |
| Membuat dan mengubah KPI, target, hari libur | ya | hanya melihat |
| Mengimpor laporan Guardian | ya | tidak |
| Mengelola wilayah, outlet, produk, pengaturan | ya | tidak |
| Mengelola akun | semua | hanya BA |
| Koreksi atau tambah penjualan dan stok BA | ya, dengan alasan | tidak |
| Melihat log audit | ya | tidak |

Hak ini ditegakkan di server. Tombol yang bukan hakmu memang tidak ditampilkan, tetapi yang
menjaga adalah server.

### Rutinitas harian
1. **Ringkasan**: unit terjual, transaksi, hari kerja aktif dan perbandingan dengan periode
   sebelumnya. Panel **Hari ini live** menampilkan BA yang sedang bertugas, unit, dan transaksi
   terbaru (diperbarui tiap 15 detik). Saring dengan periode, wilayah, outlet, atau BA. Grafik
   tersedia juga sebagai tabel.
2. **Capaian**: skor gabungan dan capaian tiap KPI per BA. Ketuk nama untuk melihat rinciannya.
   Warna selalu disertai kata (Merah, Kuning, Hijau). Ambangnya di *Pengaturan*.
3. **Penjualan**: log semua transaksi. Manager bisa **Batalkan**, **Koreksi** (transaksi lama
   dibatalkan dan diganti), atau **Tambah transaksi** yang terlewat, selalu dengan alasan dan tercatat.
4. **Perlu dilihat**: tanda untuk dilihat saja, tidak ada hukuman atau pemotongan otomatis.
   Jenisnya: kemungkinan ada tambahan stok, klaim melebihi selisih stok, banyak transaksi dalam jeda
   singkat, transaksi di luar jam buka, sinkron tertunda, BA jauh di atas rata-rata, hari kerja
   tidak ditutup. Tandai *Dilihat* atau *Abaikan*.
5. **Ekspor**: tombol *Ekspor* pada Ringkasan (peringkat, log penjualan) menghasilkan CSV atau Excel.

### Mengatur KPI dan target (Manager)
- **KPI** adalah metrik + periode: unit terjual, unit per produk atau range, jumlah transaksi, unit
  per transaksi, hari aktif; per hari, minggu, bulan, atau rentang tanggal.
- **Target** menempel pada KPI dengan cakupan: semua BA, satu outlet, satu BA, atau BA di outlet
  tertentu. Bila beberapa berlaku, yang paling spesifik dipakai. Setiap target punya **bobot**
  (pengaruh pada skor gabungan), **batas atas skor** (capaian di atas batas dihitung sampai batas),
  dan pilihan **proporsional** terhadap hari tidak bekerja.
- Perubahan berlaku mulai tanggal yang kamu pilih dan **tidak mengubah periode yang sudah lewat**.
  Koreksi surut hanya lewat kotak *Koreksi surut*, wajib beralasan dan tercatat.
- **Riwayat versi** menunjukkan semua versi KPI dan target. Tombol *Salin ke BA atau outlet lain*
  menggandakan target.
- **Hari libur**: tandai libur nasional dan cuti BA supaya target proporsional adil.

### Verifikasi dengan laporan Guardian (tiap bulan)
1. Halaman **Verifikasi**, *Unggah* berkas CSV atau XLSX laporan bulanan (maksimal 5 MB). Contoh:
   `docs/contoh_laporan_guardian.csv`.
2. **Petakan kolom**: pilih kolom outlet, produk, jumlah (tanggal opsional). Simpan pemetaan sebagai
   templat supaya bulan depan tinggal dipakai.
3. **Cocokkan nama**: nama yang pasti dicocokkan otomatis. Konfirmasi yang ragu-ragu, sekali
   dikonfirmasi diingat untuk bulan depan.
4. **Selesaikan**: bulan itu menjadi **Final**. Sebelum itu semua angka bulan berjalan berlabel
   **Sementara (belum diverifikasi)**.
- Hasil: per outlet, produk, dan bulan, **Terverifikasi = yang lebih kecil antara klaim BA dan
  Guardian**. Status *Sesuai*, *Melebihi* (klaim lebih besar dari Guardian), *Tidak ada di laporan*.
- Ingat: laporan Guardian mencakup pembelian tanpa peran BA, jadi rekonsiliasi ini **membatasi**
  klaim, tidak membuktikannya. Hasilnya hanya ditampilkan, keputusan tetap di tangan manusia.

### Mengelola akun
- *Pengguna*, **Akun baru** (hanya Manager untuk Manager dan SPV; SPV hanya menambah BA). Seorang BA
  punya satu wilayah. **Impor BA dari CSV** untuk banyak akun sekaligus.
- **Reset kata sandi**: kata sandi sementara tampil **satu kali**, berikan langsung ke pemiliknya.
  Semua perangkatnya otomatis keluar.
- **Reset 2FA** (Manager): bila ponsel dan kode pemulihan hilang. Akun mendaftar 2FA lagi saat masuk.
- Akun tidak dihapus, hanya **dinonaktifkan**: riwayat penjualan tetap utuh.

### Data master dan pengaturan (Manager)
- **Data master**: wilayah, outlet (jam buka dan tutup opsional, dipakai tanda "di luar jam"), produk
  (31 SKU). Ketiganya bisa diimpor dari CSV (periksa dulu sebelum disimpan).
- **Pengaturan**: ambang warna (merah di bawah 70, hijau dari 100 secara bawaan), batas input,
  jendela batal 5 menit, ambang anomali. **Kembalikan ke bawaan** tersedia per nilai.
- **Log audit**: siapa mengubah apa dan kapan, tidak bisa diubah atau dihapus.
