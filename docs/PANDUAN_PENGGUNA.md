# Panduan pengguna Tractivity

Tractivity (Regenesis Retail Productivity Tracker) mengukur produktivitas Derma Advisor Uriage di outlet Guardian.

Dua halaman, masing-masing muat dicetak satu lembar A4: halaman 1 untuk DA, halaman 2 untuk
Manager dan SPV.

---

## Halaman 1. Untuk DA

### Sebelum mulai
- Atasan memberimu **nama pengguna** dan **kata sandi sementara**. Saat masuk pertama kali kamu
  diminta membuat kata sandi baru (minimal 10 karakter). Jangan beri tahu siapa pun.
- Buka alamat aplikasi di Chrome, lalu pilih menu titik tiga, **Tambahkan ke layar utama**. Setelah
  itu aplikasi terbuka seperti aplikasi biasa.

### Satu hari kerja
1. **Mulai hari kerja.** Di layar *Hari Ini* ketuk **Mulai hari kerja**. Pilih outlet tempatmu
   bertugas (outlet yang sudah dipakai DA lain hari ini tidak bisa dipilih), lalu **Hitung stok
   awal**.
2. **Hitung stok awal.** Hitung isi rak dan laci, produk demi produk (31 produk, dikelompokkan per
   range). **0 adalah jawaban yang sah** (rak kosong): ketuk **-** sampai 0 atau ketik 0. Angka awal diambil
   dari stok akhir terakhir di outlet itu: ubah kalau berbeda. Tombol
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
6. **Lupa menutup kemarin?** Kamu tetap bisa **memulai hari baru**; hari lama tampil di layar *Hari
   Ini* sebagai belum ditutup. Tutup lewat tombolnya, atau minta Manager menutupkan (ia wajib menulis
   alasan, dan hari itu ditutup tanpa hitungan stok akhir).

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
  perangkat yang tidak lagi kamu pakai). Tema terang atau gelap diganti dengan tombol matahari atau bulan
  di bagian atas, tanpa memuat ulang.
- Kalau muncul "Terlalu banyak permintaan", tunggu hitungan mundur di tombolnya; catatanmu aman.
- Satu DA satu outlet per hari. Kalau outlet yang kamu butuhkan tertulis "Dipakai DA lain hari ini",
  hubungi atasan.

---

## Halaman 2. Untuk Manager dan SPV

### Masuk
Nama pengguna (boleh berupa alamat email) dan kata sandi, atau tombol **sidik jari atau wajah** bila perangkat itu sudah didaftarkan di
*Akun*. Akun baru mengganti kata sandi lalu langsung masuk; tidak ada dua faktor atau aplikasi autentikator lagi. Bila layar tidak
disentuh selama 20 menit, aplikasi memberi peringatan dua menit sebelumnya lalu keluar sendiri; sesi juga berakhir paling lama 12 jam
setelah masuk.

### Siapa boleh apa
| | Manager | SPV |
|---|---|---|
| Melihat semua dasbor, mengekspor | ya | ya |
| Menandai "Perlu dilihat" sebagai dilihat atau diabaikan | ya | ya |
| Melihat hasil verifikasi Guardian | ya | ya |
| Membuat dan mengubah KPI, target, hari libur | ya | hanya melihat |
| Mengimpor laporan Guardian | ya | tidak |
| Mengelola wilayah, outlet, produk, pengaturan | ya | tidak |
| Mengelola akun | semua | hanya DA |
| Koreksi atau tambah penjualan dan stok DA | ya, dengan alasan | tidak |
| Melihat log audit | ya | tidak |

Hak ini ditegakkan di server; tombol yang bukan hakmu memang tidak ditampilkan.

### Rutinitas harian
1. **Ringkasan**: unit terjual, transaksi, hari kerja aktif dan perbandingan dengan periode
   sebelumnya; panel **Hari ini live** (diperbarui tiap 15 detik). **Filter**: satu baris tombol (Bulan
   ini, Semua wilayah, ...) dan tombol *Filter*; pilih lalu **Terapkan**, **Atur ulang** untuk kembali.
2. **Capaian**: skor gabungan dan capaian tiap KPI per DA; warna selalu disertai kata. Ambangnya di *Pengaturan*.
3. **Penjualan**: log transaksi. Manager bisa **Batalkan**, **Koreksi** (diganti), **Tambah transaksi**; pada
   tab hari kerja **Koreksi stok**, **Buka kembali** hari yang ditutup, dan **Tutup atas nama DA** untuk
   hari yang terlupa. Semuanya wajib beralasan dan masuk log audit. Aksi penting meminta konfirmasi yang
   menyebut akibatnya; yang bisa diurungkan memakai "Urungkan".
4. **Perlu dilihat**: tanda untuk dilihat saja, tanpa hukuman otomatis (tambahan stok, klaim melebihi
   selisih stok, transaksi beruntun, di luar jam, sinkron tertunda, DA jauh di atas rata-rata, hari
   tidak ditutup). Tandai *Dilihat* atau *Abaikan*.
5. **Ekspor** (Ringkasan): peringkat dan log penjualan sebagai CSV atau Excel.

### KPI dan target (Manager)
- **KPI** = metrik (unit terjual, per produk atau range, transaksi, unit per transaksi, hari aktif) +
  periode (hari, minggu, bulan, rentang). **Target** menempel pada KPI untuk semua DA, satu outlet, satu DA,
  atau DA di outlet tertentu (yang paling spesifik dipakai), dengan **bobot**, **batas atas skor** dan
  pilihan **proporsional** terhadap hari tidak bekerja. Tandai libur di **Hari libur**.
- Perubahan berlaku dari tanggal yang dipilih dan **tidak mengubah periode yang lewat**; koreksi surut
  lewat kotak *Koreksi surut* dengan alasan. **Riwayat versi** menunjukkan semua versi.

### Verifikasi dengan laporan Guardian (tiap bulan)
1. **Verifikasi**, *Unggah* CSV atau XLSX bulanan (maksimal 5 MB). Contoh: `docs/contoh_laporan_guardian.csv`
   (rapi) dan `..._berantakan.*` (judul laporan, baris total, retur).
2. **Petakan kolom**: lihat 20 baris pertama, pilih baris judul, kolom outlet, produk, jumlah (tanggal
   opsional) dan lembar bila ada beberapa. Centang *isi turun* bila nama outlet hanya tertulis sekali per
   kelompok. Baris TOTAL dilewati, retur (negatif) dikurangkan, baris di luar bulan tidak dihitung; semuanya
   ditampilkan jumlahnya. Format pivot (outlet menyamping) belum didukung; layar menjelaskan cara mengubahnya.
3. **Cocokkan nama**: produk cocok otomatis hanya bila namanya sama setelah dirapikan, atau sangat mirip,
   unggul jelas dan **angkanya sama** (50 ml bukan 150 ml). **Outlet baru selalu kamu konfirmasi** (Mall 1
   dan Mall 2 mirip). Pilihan tampil dengan kata pembeda bergaris bawah; jawabanmu diingat bulan depan.
4. **Selesaikan**: bulan itu menjadi **Final**; sebelumnya angka bulan berjalan berlabel **Sementara**.
- **Terverifikasi = yang lebih kecil antara klaim DA dan Guardian** (*Sesuai*, *Melebihi*, *Tidak ada di
  laporan*). Laporan Guardian mencakup pembelian tanpa DA, jadi ini **membatasi** klaim, tidak
  membuktikannya; keputusan tetap di tangan manusia.

### Akun, data master, pengaturan
- *Pengguna*: **Akun baru** (Manager untuk semua peran, SPV hanya DA). Toko tempat DA bekerja diatur lewat **Atur toko kerja** (boleh di banyak wilayah) atau **Impor DA
  dari CSV**. **Reset kata sandi**: sandi sementara tampil **satu kali**; **Salin petunjuk login** menyalin
  pesan siap kirim, hasil impor bisa diunduh sebagai CSV (hapus setelah dibagikan). Semua perangkat
  pemiliknya keluar dan sidik jarinya dicabut. Akun tidak dihapus, hanya **dinonaktifkan**.
- **Data master** (Manager): wilayah, outlet (jam buka dan tutup opsional), produk (31 SKU), bisa diimpor
  dari CSV. **Pengaturan**: ambang warna (merah di bawah 70, hijau dari 100), batas input, jendela batal
  5 menit, batas sesi (hanya Superadmin), selisih cocok-otomatis Guardian, ambang anomali.
  **Log audit**: siapa mengubah apa dan kapan; tidak bisa diubah atau dihapus.


## Fitur baru untuk pilot test

### DA: mencatat pelanggan, lalu produk
1. Buka **Jual**. Layar pertama menanyakan **nama dan nomor HP pelanggan**.
2. Isi keduanya lalu ketuk **Lanjut pilih produk**. Nomor boleh ditulis 0812 3456 7890, +62 812 ... atau 62812 ...
3. Kalau pelanggan **tidak berkenan**, ketuk **Lewati, pelanggan tidak berkenan**. Transaksi tetap dicatat.
4. Pilih produk dan jumlahnya, lalu **Simpan transaksi**. Di atas daftar produk ada nama pelanggan dan tombol **Ubah**.
Hanya Manager yang bisa membaca nomor HP. Kamu melihat nama dan nomor yang disamarkan di riwayatmu.

### DA: Data traffic
Buka **Traffic** (atau kartu Data traffic di Hari Ini). Isi: orang yang datang ke toko, yang kamu approach, berapa
orang yang masuk ke lorong derma skincare, dan (kalau bisa dibaca dari kasir) transaksi Uriage menurut toko. Angka boleh
diperbarui sepanjang hari: tiap simpan menjadi satu versi baru. Jumlah transaksi Uriage dihitung otomatis dari
catatan penjualanmu. Tanpa sinyal, data tersimpan di tablet dan terkirim sendiri.

### SPV: cek stok toko
1. Buka **Stok toko**, ketuk **Cek stok toko**.
2. Pilih toko. Isi sisa stok di rak **hanya untuk produk yang kamu hitung**. Di samping tiap produk ada angka hitungan terakhir.
3. Centang **Sarankan restock ke Guardian** kalau stok toko menipis dan perlu diminta ke Guardian. Tambahkan catatan bila perlu.
4. **Simpan hitungan**. Manager langsung melihatnya. Butuh sinyal; kalau gagal, isianmu tetap di layar.

### Manager: Data traffic, Stok toko, Ekspor
- **Data traffic**: corong dari datang, di-approach, masuk lorong derma skincare sampai membeli, lalu rincian per hari kerja per DA.
  Selisih antara angka kasir dan catatan DA ditandai. **Versi** membuka riwayat isian (siapa, kapan diambil, kapan dicatat).
- **Stok toko**: toko yang perlu restock dan yang menipis ada di paling atas, juga di Ringkasan. Batas "menipis"
  diatur di Pengaturan.
- **Ekspor data**: unduh semua data dalam satu berkas Excel, atau tiap jenis sebagai Excel atau CSV. Data pelanggan
  dan akun hanya untuk Manager, dan setiap unduhan tercatat di log audit.

### Tampilan
Aplikasi selalu dibuka dengan tampilan **terang**. Di ponsel dan tablet, tombol bulan atau matahari di pojok atas
bergantian ke tampilan gelap. Di laptop (Manager dan SPV) tidak ada bilah di atas: sakelar **Mode gelap** ada tepat
di bawah logo di menu kiri, dan **Akun** ada di daftar menu itu. Filter di dasbor tampil langsung di halaman;
perubahannya berlaku seketika.

### Baru di Revisi 3
- **Pilihan dan tanggal**: daftar pilihan (wilayah, outlet, DA) membuka daftar yang bisa dicari bila panjang; di
  ponsel ia muncul dari bawah. Tanggal dipilih dari kalender (Senin di awal pekan), tidak perlu diketik.
- **20 baris per halaman**: tabel panjang memakai nomor halaman di bawahnya. Pada Penjualan, Log audit dan Perlu dilihat,
  **Muat lebih banyak** mengambil data lama; halaman tetap 20 baris.
- **Cari halaman** (laptop): tekan **Ctrl K**, ketik sebagian nama halaman (misalnya "kpi"), lalu Enter.
- **Bantuan**: halaman **Akun** punya tautan **Bantuan dan pertanyaan umum** (untuk DA dan untuk Manager atau SPV).
- **Langkah awal** (Manager): di Ringkasan muncul daftar singkat selama KPI dan target belum dibuat, belum semua DA
  masuk, atau belum ada penjualan. Daftarnya hilang sendiri bila semuanya selesai.
- **Excel yang seragam**: setiap berkas Excel punya kepala hijau, filter dan lembar **Info** (siapa yang membuat, kapan,
  dan periode datanya). Cetak dari layar (Ctrl P) memuat nama pencetak dan waktunya.

### Baru di Revisi 4

**DA**
- **Pilih shift.** Saat memulai hari kerja, setelah memilih outlet, pilih shift: Pagi (08.00 - 17.00), Middle
  (11.00 - 20.00), atau Siang (14.00 - 22.00). Tombol **Hitung stok awal** baru aktif setelah shift dipilih. Shift
  tampil di Hari Ini dan Riwayat.
- **Dua isian baru di Traffic.** *Sudah berapa lama stok kosong (jika ada)* dan *Aktivitas kompetitor (LRP,
  Bioderma, Cetaphil, dll): promo, GWP, dll*. Tulis singkat dengan kata-katamu sendiri; boleh dikosongkan.

**SPV dan Manager**
- **Stok realtime.** Perkiraan stok tiap toko per produk (hitungan terakhir dikurangi penjualan sesudahnya). Buka
  satu toko untuk rincian; ganti ke **Per produk** untuk melihat satu produk di semua toko dan **saran pemindahan
  stok** dari toko yang berlebih dan lambat ke toko yang habis. Halaman ini hanya membaca: tidak ada stok yang
  berubah. Hitung ulang di toko untuk memastikan.
- **Scorecard.** Menu **Scorecard**, **Isi scorecard**: pilih toko, jawab Ya atau Tidak, ambil foto (satu foto
  planogram, sampai lima foto promosi, maksimal 10 MB per foto), isi traffic dan penjualan kompetitor menurut store
  manager, lalu **Simpan scorecard**. Daftar dan rincian ada di halaman yang sama; foto dibuka dengan mengetuknya.
  Catatan yang sudah disimpan tidak bisa diubah.
- **Aktivitas.** Catatan terbaru DA dan SPV, terbaru di atas, diperbarui sendiri.
- **Klasifikasi toko.** Hasil kelas tiap toko dan alasannya (tombol **Mengapa**).

**Manager**
- **Atur pertanyaan scorecard.** Di Scorecard, **Atur pertanyaan**: tambah, ubah, atau matikan pertanyaan. Catatan
  lama tidak berubah.
- **Menyusun klasifikasi toko.** Klasifikasi toko punya empat tab. *Variabel*: hal yang diukur (diketik, atau diukur
  sistem dari Data traffic, penjualan, atau scorecard). *Kelas dan aturan*: kelas (S, A, B, C, atau buatan sendiri
  seperti SS) dengan peringkat dan aturan, misalnya "Lokasi sama dengan Mall Ciputra DAN Pengunjung per hari minimal
  250". *Nilai manual*: isi nilai variabel yang diketik, per toko. *Hasil*: kelas tiap toko. Toko yang nilainya belum
  ada tidak dimasukkan ke kelas atas.

**Superadmin**
- Semua yang dapat dilakukan Manager, ditambah menu **Sistem** (Ringkasan, Sesi masuk, Keamanan masuk, Basis data) dan
  **Atur kata sandi** pada titik tiga di Pengguna (kata sandi pilihan; pemilik akun wajib menggantinya saat masuk dan
  semua perangkatnya dikeluarkan).
- Menghapus data contoh dilakukan dari server (`pnpm purge:dummy`), bukan dari aplikasi.

**Tampilan**
- Huruf Poppins dan Quicksand; tulisan Tractivity hijau di tema terang dan gelap; bilah gulir hijau; gulir halus;
  tombol panah di pojok kanan bawah membawa halaman kembali ke atas; jam, hari, dan tanggal ada di kanan nama Anda
  di menu kiri (laptop).
- Bila halaman gagal dimuat atau server tidak terjangkau, tombol **Hubungi administrator sistem** membuka WhatsApp
  ke administrator.

### Baru di Revisi 5

- **Pengiriman dan pemindahan stok** (SPV, Manager): di Stok realtime, tombol **Catat pengiriman atau pemindahan**. Pilih
  *Pengiriman masuk* (barang datang dari Guardian) atau *Pemindahan antar toko*, pilih toko dan produk, isi jumlah, simpan.
  Dari tampilan **Per produk**, tombol **Catat pemindahan ini** mengisi formulir dari saran. Stok realtime lalu menyesuaikan.
- **Kunjungan toko**: daftar kerja SPV. Toko dengan peringatan (ada yang habis, stok lama tidak dihitung, lama tidak dinilai)
  di atas; tombol **Hitung stok** dan **Isi scorecard** langsung membuka formulirnya.
- **Tren scorecard**: panel di halaman Scorecard menunjukkan rata-rata skor per bulan menurut filter.
- **DA, Data traffic**: kartu *Transaksi Uriage dari catatan penjualanmu* kini paling atas. Ketuk pilihan merek dan jenis
  aktivitas kompetitor yang kamu lihat (promo, GWP, diskon, display baru, tenaga promosi); penjelasan bebas tetap boleh.
- **Ekspor**: Scorecard, Pengiriman dan pemindahan stok, Stok realtime, dan Klasifikasi toko.
- **Tabel**: tabel panjang punya gulir sendiri di dalam kotaknya, kepala tabel tetap terlihat.
- **Superadmin**: berkas cadangan dapat diunduh dari Sistem, Basis data (tercatat di log audit).

### Baru di Revisi 6

- **Wawasan** (SPV, Manager, Superadmin): menu baru di Pantau. Pilih wilayah dan periode (3, 6, 12, atau 24 bulan). Grafik garis
  menunjukkan skor scorecard per bulan; pilih **Bandingkan dengan wilayah** untuk menambah garis putus-putus wilayah lain.
  Di bawahnya: skor terakhir per wilayah, pertanyaan yang paling sering gagal, toko dari skor terendah beserta naik atau
  turunnya, aktivitas kompetitor menurut merek, jenis, dan bulan, corong traffic, dan kesehatan kunjungan.
- **Ringkasan**: panel skor scorecard enam bulan terakhir; ketuk **Buka semua** untuk Wawasan.
- **Tampilan**: semua halaman DA, SPV, Manager, dan Superadmin diperiksa di ponsel, tablet kecil, tablet, laptop, dan desktop.
  Tab, tombol segmen, dan tombol halaman kini cukup besar untuk jari.

### Superadmin: ubah username

Di **Pengguna**, menu baris, **Ubah username**. Tulis username baru dan alasannya; konfirmasi menjelaskan bahwa pemiliknya harus masuk lagi dengan
username baru. Akunnya sama, riwayatnya sama, dan sidik jari atau wajah yang sudah didaftarkan tetap berlaku (nama lama mungkin masih tampil sebagai
label di daftar passkey ponselnya). Nama yang sudah dipakai akun lain ditolak, huruf besar atau kecil tidak berbeda.

### Ekspor data untuk SPV

SPV membuka **Ekspor data** seperti Manager dan mengunduh data operasional: log penjualan (tanpa nama dan nomor HP pelanggan), Data traffic,
stok toko, hari kerja, stok harian, peringkat, scorecard, pemindahan stok, stok realtime, dan klasifikasi, per jenis atau semuanya dalam satu
berkas Excel. Data pelanggan, akun, data master, KPI, target, dan log audit hanya untuk Manager. Setiap unduhan tercatat di log audit.

### Cara kerja skema hari libur

**Hari libur: tidak ada yang perlu diisi.** Ini prinsip skemanya.

- **DA yang libur** melihat kartu "Hari ini libur" di layar Hari Ini. Ia tidak diingatkan, tidak dilaporkan ke SPV sebagai belum mulai, dan tidak
  menimbulkan temuan. Bila tetap bekerja, ia menekan **Tetap bekerja hari ini**; penjualannya dihitung dan harinya tidak mengurangi target.
- **Manager dan Superadmin** menandai libur di **Hari libur**: pilih DA (atau **Libur untuk semua DA** untuk libur nasional), rentang tanggal, dan
  alasan. Untuk tanggal yang sudah lewat, alasan wajib jelas (minimal 5 huruf) dan perubahan dicatat sebagai mundur.
- **SPV** melihat daftar libur dan baris **Libur** di Aktivitas, tetapi tidak mengubahnya.
- Target yang "proporsional" dikurangi sebanyak hari libur yang tidak dikerjakan.

Tabel lengkap situasi demi situasi: `docs/launch/SKEMA_HARI_LIBUR.md`.

### Baru di Revisi 7

- **Notifikasi**: di **Akun**, bagian Notifikasi, ketuk **Aktifkan di perangkat ini** dan izinkan di dialog peramban (atau jawab Aktifkan
  pada ajakan di layar awal). DA mendapat pengingat mulai kerja 10 menit sebelum jam shift (bila belum membuka hari) dan pengingat tutup
  hari. SPV, Manager, dan Superadmin mendapat kabar DA belum mulai kerja, temuan baru di Perlu dilihat, dan scorecard di bawah 50 persen.
  Tiap jenis punya saklar sendiri; **Kirim notifikasi uji** memastikan perangkat ini menerima. Di iPhone dan iPad, tambahkan aplikasi
  ke Layar Utama lebih dulu. Bila izin ditolak, izinkan lagi lewat pengaturan situs di peramban.
- **Tema terang** kini tetap terang di peramban yang diatur menggelapkan halaman web. Tema gelap tetap tersedia dari tombol tema.

### Baru di Revisi 8

- **DA (Derma Advisor)** adalah istilah di semua layar; BA tidak dipakai lagi.
- **Nama toko dan produk**: layar memakai nama Regenesis, nama Guardian tampil kecil di bawahnya dan tetap dipakai untuk mencocokkan laporan Guardian.
- **Masuk**: tanpa dua faktor; sidik jari atau wajah opsional di *Akun*; username boleh berupa alamat email; sesi berakhir setelah 20 menit tanpa disentuh
  (peringatan dua menit sebelumnya) atau 12 jam setelah masuk.
- **Tanpa sinyal**: halaman Hari Ini, Mulai, Jual, Traffic, Selesai, dan Riwayat terbuka dari tablet yang pernah membuka aplikasi dengan sinyal; catatan terkirim
  sendiri. Catatan DA lain di tablet yang sama menunggu pemiliknya.
- **Impor laporan Guardian** menyebut bulan dan baris yang dicari bila tidak ada yang cocok, dan membaca berkas CSV dari Excel dengan berbagai pengodean.
- **Klasifikasi toko**: halaman *Klasifikasi manual* (SPV, Manager, Superadmin) memilih kelas sebuah toko dengan tangan; *Periksa dampak* sebelum menyimpan aturan;
  tab *Nilai manual* berupa tabel yang bisa ditempel dari spreadsheet; *Mengapa* memberi satu kalimat jawaban.
- **Libur untuk semua DA**, layar DA "Hari ini libur", dan baris Libur di *Aktivitas* (bagian Cara kerja skema hari libur di atas).
- **Ekspor data untuk SPV** (data operasional, tanpa data pelanggan).
- **Data traffic**: pertanyaan "Berapa orang yang masuk ke lorong derma skincare"; data history 1 sampai 22 November menampilkan "Tidak tersedia", bukan 0.
- **Notifikasi**: kartu di *Akun* dan halaman *Sistem* berkata terus terang apakah push aktif atau mengapa tidak; tombol uji menyebut alasan kegagalan.
- **Tabel** menggeser ke samping di dalam kotaknya dengan kolom pertama tetap, dan tidak memotong kata.
- **Superadmin** bisa mengubah username seseorang dengan alasan wajib.
- **Stok sebagian**: produk yang belum dihitung di sebuah toko tidak tampil sebagai Habis.

### Baru di Revisi 9

- **Toko kerja DA**: di *Pengguna*, menu baris DA, **Atur toko kerja**: centang semua toko tempat DA itu bertugas, di wilayah mana pun, lalu
  **Simpan toko kerja**. Layar Mulai hari kerja DA hanya menampilkan toko itu. Tanpa toko kerja, DA memakai semua toko di wilayah utamanya.
- **Bantuan** kini panduan lengkap per fitur: langkah, arti setiap kolom, rumus setiap angka (misalnya Stok perkiraan), contoh, daftar isi,
  dan pencarian. Bila panduan ini dan halaman Bantuan berbeda, halaman Bantuan yang berlaku.
- **Stok realtime** menghitung pengiriman dan pemindahan yang dicatat sesudah hitungan terakhir.
- **Data Oktober** dari laporan penjualan DA masuk sebagai history: hari kerja tertutup tanpa hitungan stok.
