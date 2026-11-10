# Lembar QA pilot Tractivity

Untuk penguji pilot di https://tractivity.regenesis.co.id. Berkas untuk diisi: `docs/QA_PILOT_TESTING.xlsx` (kasus yang sama, dengan status, catatan, sheet Temuan dan Ringkasan). Dibuat oleh `pnpm qa:sheet`; ubah kasus di `scripts/gen-qa-sheet.ts`.

**Akun**: BA nino, desi, syafika.yahya, bobi.sakadewo; Manager ari.sulistianti; SPV john.doe (kata sandi sementara dari Manager, wajib diganti saat masuk pertama).
**Prioritas**: Kritis harus lulus; Tinggi harus lulus atau ada keputusan tertulis; Sedang dicatat.
**Jumlah kasus**: 84 (25 kritis).

## Akses dan akun

| No | Peran | Skenario | Langkah | Hasil yang diharapkan | Prioritas | Lulus |
|---|---|---|---|---|---|---|
| AK-01 | BA (tablet) | Masuk pertama dengan kata sandi sementara | 1. Buka https://tractivity.regenesis.co.id. 2. Masuk dengan nama pengguna (misal nino) dan kata sandi sementara dari Manager. | Masuk berhasil lalu langsung diminta mengganti kata sandi (kata sandi saat ini, baru, ulangi). Halaman lain tidak bisa dibuka sebelum diganti. | Kritis | [ ] |
| AK-02 | BA | Ganti kata sandi: aturan | Isi kata sandi baru yang pendek (misal "pendek"). Lalu isi yang valid (minimal 10 karakter). | Yang pendek ditolak dengan pesan jelas. Yang valid diterima dan BA masuk ke Hari Ini. | Tinggi | [ ] |
| AK-03 | BA | Kata sandi salah | Masuk dengan kata sandi salah satu kali. | Pesan berbahasa Indonesia, tetap di halaman masuk, tidak membocorkan apakah nama pengguna ada. | Tinggi | [ ] |
| AK-04 | BA | Akun terkunci setelah lima kali salah | Masukkan kata sandi salah lima kali berturut-turut, lalu coba kata sandi yang benar. | Akun terkunci sementara (sekitar 15 menit) dengan pesan yang jelas; tombol menunjukkan hitung mundur. Manager melihat kejadian di Log audit. | Tinggi | [ ] |
| AK-05 | Manager (laptop) | Masuk pertama Manager dan pemasangan 2FA | Masuk sebagai ari.sulistianti dengan kata sandi sementara, ganti kata sandi, ikuti 4 langkah 2FA: pasang aplikasi autentikator, pindai QR (coba juga Salin kunci), ketik 6 angka, simpan kode pemulihan. | Setiap langkah jelas. Tombol Selesai baru aktif setelah kotak "Saya sudah menyimpan kode pemulihan" dicentang. Setelah selesai masuk ke Ringkasan. | Kritis | [ ] |
| AK-06 | Manager | Masuk berikutnya dengan kode 2FA | Keluar lalu masuk lagi: kata sandi, lalu kode 6 angka. | Kode salah ditolak dengan pesan; kode benar masuk. Kode yang sama tidak bisa dipakai dua kali. | Kritis | [ ] |
| AK-07 | Manager | Kode pemulihan | Keluar, masuk dengan kata sandi, pilih memakai kode pemulihan, ketik salah satu kode. | Masuk berhasil; kode itu tidak bisa dipakai lagi. Sisa kode tampil di halaman Akun. | Tinggi | [ ] |
| AK-08 | SPV | Masuk pertama SPV dan 2FA | Sama dengan Manager untuk akun john.doe. | SPV wajib memasang 2FA sebelum bisa membuka dashboard. | Kritis | [ ] |
| AK-09 | Manager | Ingat perangkat (perangkat tepercaya) | Saat masuk dengan 2FA, centang ingat perangkat ini. Keluar lalu masuk lagi di peramban yang sama. Lalu cabut perangkat di halaman Akun. | Masuk berikutnya tanpa kode sampai dicabut; setelah dicabut kode diminta lagi. | Sedang | [ ] |
| AK-10 | Semua | Keluar akun | Buka Akun, tekan Keluar, konfirmasi. | Kembali ke halaman masuk. Tombol Kembali peramban tidak membuka halaman yang butuh login. | Tinggi | [ ] |
| AK-11 | Semua | Sesi habis | Biarkan aplikasi terbuka tanpa aktivitas lama (atau hapus cookie dari peramban lain), lalu lakukan tindakan. | Muncul pemberitahuan sesi berakhir dan diarahkan masuk lagi; data yang belum terkirim di tablet BA tidak hilang. | Tinggi | [ ] |
| AK-12 | Semua | Alamat dan HTTPS | Buka alamat dengan http:// (tanpa s) dan dengan https://. | Selalu berakhir di https dengan gembok valid dan nama tractivity.regenesis.co.id; tidak ada peringatan sertifikat. | Kritis | [ ] |
| AK-13 | Manager | Reset kata sandi dan reset 2FA | Di Pengguna: reset kata sandi seorang BA lalu minta BA itu masuk. Untuk akun staf coba Reset 2FA. | Kata sandi sementara tampil sekali, ada tombol Salin petunjuk login. BA wajib menggantinya. Semua perangkat lama akun itu keluar. | Tinggi | [ ] |

## Perangkat dan aplikasi

| No | Peran | Skenario | Langkah | Hasil yang diharapkan | Prioritas | Lulus |
|---|---|---|---|---|---|---|
| PW-01 | BA (tablet Android) | Pasang aplikasi di layar utama | Di Chrome, menu titik tiga, pilih Instal aplikasi (atau Tambahkan ke layar utama). Buka dari ikon. | Aplikasi terbuka layar penuh dengan nama Tractivity dan ikon burung hijau. Tema dan login tetap berfungsi. | Tinggi | [ ] |
| PW-02 | BA | Tanpa sinyal | Matikan wifi dan data seluler, buka aplikasi dari ikon. | Muncul halaman "Kamu sedang offline" yang jelas, bukan layar kosong. Setelah sinyal kembali aplikasi bisa dipakai lagi. | Tinggi | [ ] |
| PW-03 | BA | Rotasi dan ukuran layar | Putar tablet potret dan lanskap di Hari Ini, Jual, Performa. | Tata letak rapi di kedua arah, tidak ada teks terpotong, tombol utama mudah dijangkau jempol. | Sedang | [ ] |
| PW-04 | BA | Notifikasi koneksi | Saat memakai aplikasi, matikan lalu nyalakan sinyal. | Muncul pemberitahuan "Kamu sedang offline" dan "Kembali online" yang hilang sendiri. Lencana di atas menunjukkan status simpan. | Sedang | [ ] |

## BA: hari kerja dan penjualan

| No | Peran | Skenario | Langkah | Hasil yang diharapkan | Prioritas | Lulus |
|---|---|---|---|---|---|---|
| BA-01 | BA (nino) | Layar Hari Ini sebelum mulai | Masuk sebagai BA yang belum membuka hari. | Sapaan nama, tanggal hari ini, tombol "Mulai hari kerja". Menu Jual menjelaskan harus mulai hari kerja dulu. | Tinggi | [ ] |
| BA-02 | BA | Pilihan outlet hanya di wilayahnya | Buka Mulai hari kerja. | Hanya outlet di wilayah BA itu yang tampil (Nino: outlet BOGOR). Tombol Hitung stok awal mati sampai outlet dipilih. | Kritis | [ ] |
| BA-03 | BA | Hitung stok awal 31 produk | Pilih outlet, Hitung stok awal. Isi jumlah semua produk (coba tombol "Isi sisanya 0"). Perhatikan penghitung "x dari 31 produk sudah dihitung". | Tombol Mulai hari kerja baru aktif setelah semua produk terisi. Angka 0 diterima. Setelah simpan: "Dibuka pukul ... di <outlet>". | Kritis | [ ] |
| BA-04 | BA | Satu outlet satu BA per hari | BA kedua (di wilayah yang sama bila ada) mencoba membuka outlet yang sama pada hari yang sama. | Ditolak dengan pesan jelas; satu BA juga tidak bisa membuka dua outlet pada satu hari. | Tinggi | [ ] |
| BA-05 | BA | Pertanyaan pelanggan sebelum produk | Buka Jual. | Layar pertama menanyakan nama dan nomor HP pelanggan, ada tombol "Lewati, pelanggan tidak berkenan". | Tinggi | [ ] |
| BA-06 | BA | Nomor HP: format | Isi nomor 0812 3456 7890, lalu +62 812 3456 7890, lalu 62812..., lalu nomor yang tidak masuk akal ("abc"). | Tiga format pertama diterima; yang tidak valid ditolak dengan pesan. | Sedang | [ ] |
| BA-07 | BA | Catat penjualan beberapa produk | Pilih satu pelanggan, cari produk (ketik sebagian nama), ketuk Tambah beberapa kali, ubah jumlah, tambah produk lain, Simpan transaksi. | Ringkasan "n produk, m pcs" benar. Setelah simpan muncul "Transaksi tersimpan". Jumlah per produk 1 sampai 50; di luar itu ditolak. | Kritis | [ ] |
| BA-08 | BA | Batalkan penjualan tepat setelah simpan | Setelah menyimpan, tekan Batalkan dalam beberapa menit pertama. | Muncul "Transaksi dibatalkan". Penjualan tidak lagi dihitung di Hari Ini dan Performa. Transaksi tetap terlihat di riwayat dengan tanda batal (tidak dihapus). | Tinggi | [ ] |
| BA-09 | BA | Koreksi penjualan hari ini dari Riwayat | Buka Riwayat, pilih hari ini, batalkan penjualan milik sendiri. | Bisa untuk hari ini saja dan hanya milik sendiri. Hari sebelumnya tidak bisa dikoreksi BA (hubungi Manager). | Tinggi | [ ] |
| BA-10 | BA | Penjualan saat offline | Matikan sinyal, catat satu penjualan, lihat lencana di atas, nyalakan sinyal. | Penjualan langsung tampil tersimpan dan lencana menunjukkan jumlah yang menunggu. Setelah online terkirim sendiri satu kali (tidak ganda). Manager melihatnya di dashboard. | Kritis | [ ] |
| BA-11 | BA | Ketuk dua kali Simpan | Ketuk Simpan transaksi dua kali cepat. | Hanya satu transaksi tercatat. | Tinggi | [ ] |
| BA-12 | BA | Data traffic | Buka Traffic, isi yang datang ke toko, yang disapa, yang melihat-lihat; simpan. Ubah lagi nanti hari itu. Coba isi "disapa" lebih besar dari "datang". | Tersimpan dengan keterangan jam. Boleh diperbarui sepanjang hari (menjadi versi baru). Angka yang tidak masuk akal ditolak. Transaksi Uriage dihitung otomatis dari penjualan. | Tinggi | [ ] |
| BA-13 | BA | Layar Performa | Buka Performa setelah beberapa penjualan (dan setelah Manager membuat KPI). | Capaian hari ini terhadap target tampil dengan warna, ikon dan kata (tidak hanya warna). Tanpa KPI muncul penjelasan, bukan layar kosong. | Sedang | [ ] |
| BA-14 | BA | Riwayat | Buka Riwayat. | Daftar hari kerja sebelumnya dengan ringkasan; tidak menampilkan data BA lain. | Sedang | [ ] |
| BA-15 | BA | Selesai hari kerja | Hari Ini, Tutup hari kerja, hitung stok akhir 31 produk, simpan. | Hari ditutup. Setelah itu penjualan baru tidak bisa dicatat dan layar menjelaskan. | Kritis | [ ] |
| BA-16 | BA | Lupa menutup hari | Biarkan satu hari tidak ditutup sampai besok. | Hari berikutnya ada pemberitahuan; Manager atau SPV melihatnya di Perlu dilihat dan Manager bisa menutup atas nama BA. | Sedang | [ ] |

## SPV

| No | Peran | Skenario | Langkah | Hasil yang diharapkan | Prioritas | Lulus |
|---|---|---|---|---|---|---|
| SP-01 | SPV | Dashboard hanya yang diizinkan | Masuk sebagai SPV, lihat menu. | Ringkasan, Capaian, Penjualan, Data traffic, Stok toko, Perlu dilihat, Verifikasi (lihat), KPI (lihat), Hari libur (lihat), Pengguna, Akun, Bantuan. Tidak ada Data master, Ekspor data, Pengaturan, Log audit. | Kritis | [ ] |
| SP-02 | SPV | Halaman Manager dibuka lewat alamat langsung | Ketik /dasbor/pengaturan, /dasbor/master, /dasbor/audit, /dasbor/ekspor di peramban. | Halaman 403 yang jelas dengan tombol kembali; tidak ada datanya. | Kritis | [ ] |
| SP-03 | SPV | Akun: hanya BA | Di Pengguna coba membuat akun. Pilihan peran. | Hanya bisa membuat dan mengubah akun BA; tidak bisa menjadikan siapa pun Manager atau SPV, dan tidak bisa mengubah akun Manager atau SPV. | Kritis | [ ] |
| SP-04 | SPV | Cek stok toko | Stok toko, Cek stok toko, pilih toko, isi sisa stok beberapa produk (satu sengaja 0 atau 1), centang "Sarankan restock ke Guardian", simpan. | Hitungan tersimpan dengan jam diambil dan dicatat. Manager langsung melihat toko itu berstatus Perlu restock. Tidak ada stok yang ditambah atau dikurangi (hanya pembacaan). | Tinggi | [ ] |
| SP-05 | SPV | SPV tidak bisa mengubah KPI atau hari libur | Buka KPI dan target, Hari libur. | Hanya lihat; tidak ada tombol tambah atau ubah. | Tinggi | [ ] |

## Manager: pengelolaan

| No | Peran | Skenario | Langkah | Hasil yang diharapkan | Prioritas | Lulus |
|---|---|---|---|---|---|---|
| MG-01 | Manager | Langkah awal di Ringkasan | Buka Ringkasan pertama kali. | Panel Langkah awal: Buat KPI dan target, BA masuk pertama kali (x dari 4), Penjualan pertama. Langkah selesai bertanda centang; panel hilang bila semua selesai. | Sedang | [ ] |
| MG-02 | Manager | Buat KPI dan target | KPI dan target, KPI baru: pilih metrik dan periode, simpan (muncul pertanyaan konfirmasi). Tambah target untuk semua BA, lalu satu target khusus satu BA. | KPI tampil Aktif dengan tanggal mulai. Target khusus BA mengalahkan target semua BA. Perubahan berlaku mulai tanggal yang dipilih, periode lalu tidak berubah. Riwayat versi tersedia. | Kritis | [ ] |
| MG-03 | Manager | Halaman Capaian | Setelah ada penjualan dan KPI, buka Capaian dan ganti periode, bulan, wilayah, urutan. | Skor tiap BA dan status (merah di bawah 70 persen, hijau mulai 100 persen, kuning di antaranya) dengan ikon dan kata. Rincian per KPI terbuka. | Tinggi | [ ] |
| MG-04 | Manager | Tandai hari tidak bekerja | Hari libur, pilih BA dan tanggal, beri alasan, Tandai. Lalu hapus tanda (ada konfirmasi). | Tanda muncul di tabel bulan itu. Target proporsional memperhitungkan hari itu. Hapus meminta konfirmasi lalu muncul "Tanda dihapus". | Sedang | [ ] |
| MG-05 | Manager | Kelola pengguna | Pengguna: buat BA baru (wilayah wajib), Ubah nama, Nonaktifkan lalu Aktifkan lagi. | Kata sandi sementara tampil sekali. Akun nonaktif tidak bisa masuk dan semua perangkatnya keluar. Aksi lain ada di menu titik tiga di tiap baris. | Tinggi | [ ] |
| MG-06 | Manager | Ganti nama SPV sementara | Ubah "John Doe" menjadi nama SPV yang sebenarnya. | Nama berubah di daftar, sidebar dan log; nama pengguna login tidak otomatis berubah (info ke SPV bila perlu). | Sedang | [ ] |
| MG-07 | Manager | Data master: wilayah, outlet, produk | Tambah outlet baru, ubah jam buka, nonaktifkan produk, impor CSV kecil. | Perubahan tampil, ada pemeriksaan sebelum simpan untuk impor. Data master tidak bisa diubah SPV. | Sedang | [ ] |
| MG-08 | Manager | Pengaturan | Pengaturan: ubah satu ambang (misal merah di bawah 60), Simpan Pengaturan (konfirmasi). Atur ulang ke bawaan. | Perubahan berlaku di warna Capaian dan tercatat di Log audit. Tombol Simpan mati bila tidak ada perubahan. | Sedang | [ ] |
| MG-09 | Manager | Koreksi penjualan BA | Penjualan: pilih transaksi BA, koreksi atau batalkan dengan alasan. | Wajib alasan; transaksi lama tetap ada bertanda batal, penggantinya baru; tercatat di Log audit dengan siapa dan kapan. | Tinggi | [ ] |
| MG-10 | Manager | Verifikasi dengan laporan Guardian | Verifikasi, impor berkas laporan Guardian (contoh di docs/contoh_laporan_guardian*.xlsx atau laporan asli), periksa pencocokan outlet dan produk, konfirmasi. | Hasil per outlet dan produk: SESUAI, MELEBIHI, TIDAK ADA DI LAPORAN. Layar menyatakan bahwa ini membatasi klaim, bukan membuktikan. Nama yang meragukan meminta pilihan Manager. Bulan menjadi Final setelah dikonfirmasi. | Tinggi | [ ] |
| MG-11 | Manager | Perlu dilihat (tanda anomali) | Buka Perlu dilihat, tandai Dilihat atau Abaikan. | Tanda hanya untuk dilihat, bukan hukuman. Abaikan tidak memakai dialog dan ada tombol Urungkan. | Sedang | [ ] |
| MG-12 | Manager | Log audit | Log audit setelah beberapa tindakan di atas. | Setiap perubahan, koreksi, impor, ekspor, dan masuk gagal tercatat dengan waktu dan pelaku. Tidak ada cara mengubah atau menghapus entri. | Tinggi | [ ] |

## Data, laporan dan ekspor

| No | Peran | Skenario | Langkah | Hasil yang diharapkan | Prioritas | Lulus |
|---|---|---|---|---|---|---|
| DT-01 | Manager | Angka Ringkasan sama dengan log penjualan | Catat total unit di Ringkasan (periode bulan ini). Bandingkan dengan jumlah unit di Penjualan (log) dan ekspor log-penjualan. | Angkanya sama (penjualan yang dibatalkan tidak dihitung). | Kritis | [ ] |
| DT-02 | Manager | Angka BA sama dengan angka Manager | Bandingkan "Unit terjual" di Hari Ini BA dengan baris BA itu di Peringkat BA (periode Hari ini). | Sama. | Kritis | [ ] |
| DT-03 | Manager | Filter dan halaman 20 baris | Penjualan atau Pengguna dengan banyak baris; ganti periode (7 hari, Bulan ini, Rentang bebas) dan Wilayah, Outlet, BA. | Maksimal 20 baris per halaman dengan nomor halaman dan rentang "Menampilkan x sampai y dari z". Filter berlaku seketika dan ikut di alamat halaman. | Sedang | [ ] |
| DT-04 | Manager | Ekspor Excel dan CSV | Ekspor data: unduh satu berkas Excel semua data, lalu satu jenis sebagai Excel dan CSV. Buka di Excel. | Kepala tabel hijau dan terbeku, ada filter, angka berformat, lembar Info berisi pembuat, waktu, periode. CSV terbaca benar (huruf dan angka). Tiap unduhan tercatat di Log audit. | Tinggi | [ ] |
| DT-05 | SPV | SPV dan data pribadi | Ekspor (dari tombol Ekspor di Ringkasan atau Data traffic) sebagai SPV. | Log penjualan SPV tanpa nama dan nomor pelanggan; data pelanggan dan akun tidak tersedia. | Kritis | [ ] |
| DT-06 | Manager | Cetak halaman | Buka Capaian atau Penjualan, tekan Ctrl P. | Pratinjau memuat logo, nama pencetak dan waktu; tanpa menu, filter, tombol; kartu tidak terpotong. | Sedang | [ ] |
| DT-07 | Manager | Grafik dan keadaan kosong | Lihat Ringkasan saat masih kosong dan setelah ada penjualan; ganti Harian, Mingguan, Bulanan. | Kosong: penjelasan, bukan grafik kosong. Ada data: garis lurus, hari berjalan putus-putus dengan catatan "Masih berjalan"; batang bulan dengan nilai. | Sedang | [ ] |
| DT-08 | Manager | Data traffic dan stok toko di dashboard | Buka Data traffic dan Stok toko setelah BA dan SPV mengisi. | Corong datang, disapa, melihat-lihat, membeli dengan persentase; selisih angka kasir ditandai. Stok toko menampilkan status Perlu restock, Menipis, Belum dicek, Aman. | Sedang | [ ] |

## Keamanan

| No | Peran | Skenario | Langkah | Hasil yang diharapkan | Prioritas | Lulus |
|---|---|---|---|---|---|---|
| KM-01 | BA | BA tidak bisa membuka dashboard | Login BA, ketik /dasbor di peramban. | Ditolak (403 atau dialihkan); tidak ada data dashboard. | Kritis | [ ] |
| KM-02 | Manager | Tanpa login tidak ada data | Di jendela samaran buka /ba, /dasbor, /dasbor/pengguna. | Semua dialihkan ke halaman masuk. | Kritis | [ ] |
| KM-03 | Manager | Ganti kata sandi mengeluarkan perangkat lain | Masuk di dua peramban dengan akun yang sama. Ganti kata sandi di satu. | Peramban lain harus masuk ulang. | Tinggi | [ ] |
| KM-04 | Manager | Perangkat yang sedang masuk | Akun, daftar perangkat, keluarkan satu perangkat. | Perangkat itu langsung keluar. | Sedang | [ ] |
| KM-05 | Semua | Teks bebas tidak berjalan sebagai skrip | Isi nama pelanggan atau alasan dengan <b>tebal</b> dan <script>alert(1)</script>. | Tampil sebagai teks apa adanya, tidak ada kotak peringatan, tidak ada format. | Tinggi | [ ] |
| KM-06 | Admin | Header keamanan | Jalankan bash docker/ops/doctor.sh di server. | Semua OK: HSTS, Content-Security-Policy, tanpa X-Powered-By, sertifikat berlaku, port 3000 dan basis data tidak terbuka. | Kritis | [ ] |
| KM-07 | Admin | Port dari luar | Dari komputer di luar jaringan, pindai port 3000, 5432, 22 server (misal nmap atau situs pemindai port). | Hanya 80 dan 443 yang terbuka (jalur Caddy) atau tidak ada (Tunnel). 22 hanya dari VPN. | Kritis | [ ] |
| KM-08 | Manager | Data pelanggan | Bandingkan tampilan nomor HP di BA (disamarkan), SPV (tidak ada), Manager (lengkap) dan Log audit (tidak memuat nomor). | Sesuai peran. | Tinggi | [ ] |

## Tampilan dan kenyamanan

| No | Peran | Skenario | Langkah | Hasil yang diharapkan | Prioritas | Lulus |
|---|---|---|---|---|---|---|
| UI-01 | Semua | Tema terang dan gelap | Bergantian tema (ponsel: tombol di pojok atas; laptop: sakelar Mode gelap di bawah logo). | Berubah halus tanpa memuat ulang, pilihan diingat. Semua teks terbaca di kedua tema, tidak ada warna yang bertabrakan. | Sedang | [ ] |
| UI-02 | Manager (laptop) | Tanpa header di laptop | Buka dashboard di laptop. | Tidak ada bilah di atas; sakelar tema dan "Cari halaman" di bawah logo, Akun di daftar menu, nama dan peran di dasar menu. | Sedang | [ ] |
| UI-03 | Manager | Cari halaman (Ctrl K) | Tekan Ctrl K, ketik "kpi", Enter. | Terbuka KPI dan target. Esc menutup. | Sedang | [ ] |
| UI-04 | Semua | Dropdown dan kalender | Pakai pilihan Wilayah/Outlet dan pemilih tanggal (Hari libur, Rentang bebas) dengan sentuhan dan papan ketik. | Daftar bisa dicari bila panjang; di ponsel muncul dari bawah; kalender Senin awal pekan, tanggal di luar batas mati. | Sedang | [ ] |
| UI-05 | Semua | Huruf dan kerapian | Periksa judul, label, angka di tabel dan kartu di beberapa halaman. | Judul Fredoka, teks Quicksand, angka sejajar di kolom, tidak ada teks terpotong atau saling menimpa. | Sedang | [ ] |
| UI-06 | Semua | Memuat dan keadaan kosong | Perhatikan saat halaman dimuat dan saat tidak ada data. | Ada kerangka muat sebelum isi, bilah tipis di atas saat berpindah halaman, setiap daftar kosong menjelaskan langkah berikutnya. | Sedang | [ ] |
| UI-07 | Semua | Bantuan | Akun, Bantuan dan pertanyaan umum, buka satu pertanyaan. | Jawaban membuka di tempat dan sesuai kenyataan layar. | Sedang | [ ] |
| UI-08 | Manager (ponsel) | Dashboard di ponsel | Buka dashboard di ponsel 360 lebar. | Tidak menggulir ke samping; tabel menggulir di dalam kartunya dengan kolom nama tetap; menu bawah dan Lainnya berfungsi. | Sedang | [ ] |

## Kecepatan dan keandalan

| No | Peran | Skenario | Langkah | Hasil yang diharapkan | Prioritas | Lulus |
|---|---|---|---|---|---|---|
| KN-01 | BA (tablet, 4G) | Kecepatan buka | Buka aplikasi (sudah terpasang) dengan sinyal seluler biasa, ukur dengan jam. | Hari Ini tampil dalam sekitar 3 detik pertama kali dan lebih cepat setelahnya; pindah menu terasa instan. | Tinggi | [ ] |
| KN-02 | 4 BA bersamaan | Empat BA memakai aplikasi bersamaan | Keempat BA membuka hari dan mencatat penjualan pada waktu yang sama. | Tidak ada yang lambat atau gagal; Manager melihat keempatnya di panel Hari ini live (diperbarui tiap 15 detik). | Tinggi | [ ] |
| KN-03 | Admin | Server dinyalakan ulang | Restart server (sudo reboot) atau dc restart app saat tidak ada yang memakai. | Aplikasi naik sendiri; BA yang sedang offline tidak kehilangan penjualan. | Tinggi | [ ] |
| KN-04 | BA | Sinyal naik turun | Catat penjualan saat sinyal lemah. | Penjualan tidak ganda dan tidak hilang; lencana menunjukkan antrean. | Tinggi | [ ] |

## Infrastruktur (admin server)

| No | Peran | Skenario | Langkah | Hasil yang diharapkan | Prioritas | Lulus |
|---|---|---|---|---|---|---|
| IN-01 | Admin | Pemasangan di server | Ikuti docs/DEPLOY_CEPAT.md sampai skrip install.sh selesai. | Aplikasi siap, doctor.sh tanpa FAIL, alamat terbuka dari data seluler. | Kritis | [ ] |
| IN-02 | Admin | Cadangan harian | Esok harinya lihat folder backups atau jalankan dc exec backup /ops/backup.sh. | Berkas .dump baru bertanggal; doctor.sh menyatakan umur cadangan wajar. | Kritis | [ ] |
| IN-03 | Admin | Uji pemulihan | bash docker/ops/restore-test.sh backups/NAMA.dump | Pemulihan ke basis data uji berhasil dan jumlah baris wajar; data asli tidak tersentuh. | Kritis | [ ] |
| IN-04 | Admin | Salinan .env dan cadangan di luar server | Pastikan .env tersimpan di tempat aman dan cadangan disalin ke mesin lain. | Ada salinan yang bisa dibuka bila server rusak. | Kritis | [ ] |
| IN-05 | Admin | Perbarui aplikasi | Kirim arsip kode baru, jalankan bash docker/ops/update.sh. | Cadangan dibuat dulu, aplikasi naik kembali dan siap; data utuh. | Tinggi | [ ] |
| IN-06 | Admin | Sertifikat dan jam | doctor.sh: masa berlaku sertifikat dan sinkron jam. | Sertifikat lebih dari 14 hari; jam tersinkron (kode 2FA bergantung padanya). | Tinggi | [ ] |

