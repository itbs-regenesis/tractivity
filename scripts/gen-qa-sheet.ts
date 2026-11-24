// Writes the QA sheet for the pilot test: docs/QA_PILOT_TESTING.xlsx (to fill in) and
// docs/QA_PILOT_TESTING.md (to read). The cases are written once, here.
//   pnpm qa:sheet
import { writeFileSync } from 'node:fs';
import ExcelJS from 'exceljs';

type Priority = 'Kritis' | 'Tinggi' | 'Sedang';
type Case = {
  area: string;
  who: string;
  title: string;
  steps: string;
  expect: string;
  priority: Priority;
};

const AREAS = {
  AK: 'Akses dan akun',
  PW: 'Perangkat dan aplikasi',
  BA: 'DA: hari kerja dan penjualan',
  SP: 'SPV',
  MG: 'Manager: pengelolaan',
  DT: 'Data, laporan dan ekspor',
  KM: 'Keamanan',
  UI: 'Tampilan dan kenyamanan',
  KN: 'Kecepatan dan keandalan',
  IN: 'Infrastruktur (admin server)',
  R4: 'Revisi 4: fitur dan tampilan baru',
  R7: 'Revisi 6 dan 7: wawasan, notifikasi, tema',
  R8: 'Revisi 8: nama, DA, sesi, offline, klasifikasi, libur, ekspor, tabel',
} as const;
type Key = keyof typeof AREAS;

const C = (
  area: Key,
  who: string,
  title: string,
  steps: string,
  expect: string,
  priority: Priority = 'Tinggi',
): [Key, Case] => [area, { area: AREAS[area], who, title, steps, expect, priority }];

const RAW: Array<[Key, Case]> = [
  // ---- AK
  C(
    'AK',
    'DA (tablet)',
    'Masuk pertama dengan kata sandi sementara',
    '1. Buka https://tractivity.regenesis.co.id. 2. Masuk dengan nama pengguna (misal nino) dan kata sandi sementara dari Manager.',
    'Masuk berhasil lalu langsung diminta mengganti kata sandi (kata sandi saat ini, baru, ulangi). Halaman lain tidak bisa dibuka sebelum diganti.',
    'Kritis',
  ),
  C(
    'AK',
    'BA',
    'Ganti kata sandi: aturan',
    'Isi kata sandi baru yang pendek (misal "pendek"). Lalu isi yang valid (minimal 10 karakter).',
    'Yang pendek ditolak dengan pesan jelas. Yang valid diterima dan DA masuk ke Hari Ini.',
    'Tinggi',
  ),
  C(
    'AK',
    'BA',
    'Kata sandi salah',
    'Masuk dengan kata sandi salah satu kali.',
    'Pesan berbahasa Indonesia, tetap di halaman masuk, tidak membocorkan apakah nama pengguna ada.',
    'Tinggi',
  ),
  C(
    'AK',
    'BA',
    'Akun terkunci setelah lima kali salah',
    'Masukkan kata sandi salah lima kali berturut-turut, lalu coba kata sandi yang benar.',
    'Akun terkunci sementara (sekitar 15 menit) dengan pesan yang jelas; tombol menunjukkan hitung mundur. Manager melihat kejadian di Log audit.',
    'Tinggi',
  ),
  C(
    'AK',
    'Manager (laptop)',
    'Masuk pertama Manager',
    'Masuk sebagai ari.sulistianti dengan kata sandi sementara, lalu ganti kata sandi sesuai petunjuk di layar.',
    'Setelah kata sandi diganti langsung masuk ke Ringkasan. Tidak ada langkah dua faktor atau kode 6 angka.',
    'Kritis',
  ),
  C(
    'AK',
    'Manager',
    'Masuk dengan sidik jari atau wajah',
    'Di Akun, tekan Tambah sidik jari atau wajah dan ikuti perintah perangkat. Keluar, lalu di halaman masuk tekan tombol sidik jari atau wajah.',
    'Masuk tanpa mengetik kata sandi. Perangkat tampil di daftar Akun. Kata sandi tetap bisa dipakai.',
    'Kritis',
  ),
  C(
    'AK',
    'Manager',
    'Mencabut perangkat sidik jari',
    'Di Akun, cabut perangkat yang tadi didaftarkan. Keluar, lalu coba masuk lagi dengan sidik jari atau wajah di perangkat itu.',
    'Perangkat hilang dari daftar dan masuk dengan sidik jari ditolak dengan pesan yang jelas. Masuk dengan kata sandi tetap berhasil.',
    'Tinggi',
  ),
  C(
    'AK',
    'SPV',
    'Masuk pertama SPV',
    'Sama dengan Manager untuk akun sigit.pratomo.',
    'SPV mengganti kata sandi lalu membuka dashboard.',
    'Kritis',
  ),
  C(
    'AK',
    'Manager',
    'Batas waktu sesi dan peringatan',
    'Masuk, lalu diamkan layar tanpa menyentuh apa pun selama 18 menit.',
    'Dua menit sebelum 20 menit muncul peringatan dengan tombol tetap masuk. Bila dibiarkan, aplikasi keluar sendiri ke halaman masuk dengan pesan sesi berakhir. Sesi juga berakhir paling lama 12 jam setelah masuk.',
    'Tinggi',
  ),
  C(
    'AK',
    'Semua',
    'Keluar akun',
    'Buka Akun, tekan Keluar, konfirmasi.',
    'Kembali ke halaman masuk. Tombol Kembali peramban tidak membuka halaman yang butuh login.',
    'Tinggi',
  ),
  C(
    'AK',
    'Semua',
    'Sesi habis',
    'Biarkan aplikasi terbuka tanpa aktivitas lama (atau hapus cookie dari peramban lain), lalu lakukan tindakan.',
    'Muncul pemberitahuan sesi berakhir dan diarahkan masuk lagi; data yang belum terkirim di tablet DA tidak hilang.',
    'Tinggi',
  ),
  C(
    'AK',
    'Semua',
    'Alamat dan HTTPS',
    'Buka alamat dengan http:// (tanpa s) dan dengan https://.',
    'Selalu berakhir di https dengan gembok valid dan nama tractivity.regenesis.co.id; tidak ada peringatan sertifikat.',
    'Kritis',
  ),
  C(
    'AK',
    'Manager',
    'Reset kata sandi',
    'Di Pengguna: reset kata sandi seorang DA lalu minta DA itu masuk.',
    'Kata sandi sementara tampil sekali, ada tombol Salin petunjuk login. DA wajib menggantinya. Semua perangkat lama dan semua sidik jari akun itu dicabut.',
    'Tinggi',
  ),

  // ---- PW
  C(
    'PW',
    'DA (tablet Android)',
    'Pasang aplikasi di layar utama',
    'Di Chrome, menu titik tiga, pilih Instal aplikasi (atau Tambahkan ke layar utama). Buka dari ikon.',
    'Aplikasi terbuka layar penuh dengan nama Tractivity dan ikon burung hijau. Tema dan login tetap berfungsi.',
    'Tinggi',
  ),
  C(
    'PW',
    'BA',
    'Tanpa sinyal',
    'Matikan wifi dan data seluler, buka aplikasi dari ikon.',
    'Muncul halaman "Kamu sedang offline" yang jelas, bukan layar kosong. Setelah sinyal kembali aplikasi bisa dipakai lagi.',
    'Tinggi',
  ),
  C(
    'PW',
    'BA',
    'Rotasi dan ukuran layar',
    'Putar tablet potret dan lanskap di Hari Ini, Jual, Performa.',
    'Tata letak rapi di kedua arah, tidak ada teks terpotong, tombol utama mudah dijangkau jempol.',
    'Sedang',
  ),
  C(
    'PW',
    'BA',
    'Notifikasi koneksi',
    'Saat memakai aplikasi, matikan lalu nyalakan sinyal.',
    'Muncul pemberitahuan "Kamu sedang offline" dan "Kembali online" yang hilang sendiri. Lencana di atas menunjukkan status simpan.',
    'Sedang',
  ),

  // ---- DA
  C(
    'BA',
    'DA (nino)',
    'Layar Hari Ini sebelum mulai',
    'Masuk sebagai DA yang belum membuka hari.',
    'Sapaan nama, tanggal hari ini, tombol "Mulai hari kerja". Menu Jual menjelaskan harus mulai hari kerja dulu.',
    'Tinggi',
  ),
  C(
    'BA',
    'BA',
    'Pilihan outlet hanya di wilayahnya',
    'Buka Mulai hari kerja.',
    'Hanya outlet di wilayah DA itu yang tampil (Nino: outlet BOGOR). Tombol Hitung stok awal mati sampai outlet dipilih.',
    'Kritis',
  ),
  C(
    'BA',
    'BA',
    'Hitung stok awal 31 produk',
    'Pilih outlet, Hitung stok awal. Isi jumlah semua produk (coba tombol "Isi sisanya 0"). Perhatikan penghitung "x dari 31 produk sudah dihitung".',
    'Tombol Mulai hari kerja baru aktif setelah semua produk terisi. Angka 0 diterima. Setelah simpan: "Dibuka pukul ... di <outlet>".',
    'Kritis',
  ),
  C(
    'BA',
    'BA',
    'Satu outlet satu DA per hari',
    'DA kedua (di wilayah yang sama bila ada) mencoba membuka outlet yang sama pada hari yang sama.',
    'Ditolak dengan pesan jelas; satu DA juga tidak bisa membuka dua outlet pada satu hari.',
    'Tinggi',
  ),
  C(
    'BA',
    'BA',
    'Pertanyaan pelanggan sebelum produk',
    'Buka Jual.',
    'Layar pertama menanyakan nama dan nomor HP pelanggan, ada tombol "Lewati, pelanggan tidak berkenan".',
    'Tinggi',
  ),
  C(
    'BA',
    'BA',
    'Nomor HP: format',
    'Isi nomor 0812 3456 7890, lalu +62 812 3456 7890, lalu 62812..., lalu nomor yang tidak masuk akal ("abc").',
    'Tiga format pertama diterima; yang tidak valid ditolak dengan pesan.',
    'Sedang',
  ),
  C(
    'BA',
    'BA',
    'Catat penjualan beberapa produk',
    'Pilih satu pelanggan, cari produk (ketik sebagian nama), ketuk Tambah beberapa kali, ubah jumlah, tambah produk lain, Simpan transaksi.',
    'Ringkasan "n produk, m pcs" benar. Setelah simpan muncul "Transaksi tersimpan". Jumlah per produk 1 sampai 50; di luar itu ditolak.',
    'Kritis',
  ),
  C(
    'BA',
    'BA',
    'Batalkan penjualan tepat setelah simpan',
    'Setelah menyimpan, tekan Batalkan dalam beberapa menit pertama.',
    'Muncul "Transaksi dibatalkan". Penjualan tidak lagi dihitung di Hari Ini dan Performa. Transaksi tetap terlihat di riwayat dengan tanda batal (tidak dihapus).',
    'Tinggi',
  ),
  C(
    'BA',
    'BA',
    'Koreksi penjualan hari ini dari Riwayat',
    'Buka Riwayat, pilih hari ini, batalkan penjualan milik sendiri.',
    'Bisa untuk hari ini saja dan hanya milik sendiri. Hari sebelumnya tidak bisa dikoreksi DA (hubungi Manager).',
    'Tinggi',
  ),
  C(
    'BA',
    'BA',
    'Penjualan saat offline',
    'Matikan sinyal, catat satu penjualan, lihat lencana di atas, nyalakan sinyal.',
    'Penjualan langsung tampil tersimpan dan lencana menunjukkan jumlah yang menunggu. Setelah online terkirim sendiri satu kali (tidak ganda). Manager melihatnya di dashboard.',
    'Kritis',
  ),
  C(
    'BA',
    'BA',
    'Ketuk dua kali Simpan',
    'Ketuk Simpan transaksi dua kali cepat.',
    'Hanya satu transaksi tercatat.',
    'Tinggi',
  ),
  C(
    'BA',
    'BA',
    'Data traffic',
    'Buka Traffic, isi yang datang ke toko, yang disapa, yang melihat-lihat; simpan. Ubah lagi nanti hari itu. Coba isi "disapa" lebih besar dari "datang".',
    'Tersimpan dengan keterangan jam. Boleh diperbarui sepanjang hari (menjadi versi baru). Angka yang tidak masuk akal ditolak. Transaksi Uriage dihitung otomatis dari penjualan.',
    'Tinggi',
  ),
  C(
    'BA',
    'BA',
    'Layar Performa',
    'Buka Performa setelah beberapa penjualan (dan setelah Manager membuat KPI).',
    'Capaian hari ini terhadap target tampil dengan warna, ikon dan kata (tidak hanya warna). Tanpa KPI muncul penjelasan, bukan layar kosong.',
    'Sedang',
  ),
  C(
    'BA',
    'BA',
    'Riwayat',
    'Buka Riwayat.',
    'Daftar hari kerja sebelumnya dengan ringkasan; tidak menampilkan data DA lain.',
    'Sedang',
  ),
  C(
    'BA',
    'BA',
    'Selesai hari kerja',
    'Hari Ini, Tutup hari kerja, hitung stok akhir 31 produk, simpan.',
    'Hari ditutup. Setelah itu penjualan baru tidak bisa dicatat dan layar menjelaskan.',
    'Kritis',
  ),
  C(
    'BA',
    'BA',
    'Lupa menutup hari',
    'Biarkan satu hari tidak ditutup sampai besok.',
    'Hari berikutnya ada pemberitahuan; Manager atau SPV melihatnya di Perlu dilihat dan Manager bisa menutup atas nama DA.',
    'Sedang',
  ),

  // ---- SP
  C(
    'SP',
    'SPV',
    'Dashboard hanya yang diizinkan',
    'Masuk sebagai SPV, lihat menu.',
    'Ringkasan, Capaian, Penjualan, Data traffic, Stok toko, Perlu dilihat, Verifikasi (lihat), KPI (lihat), Hari libur (lihat), Pengguna, Akun, Bantuan. Tidak ada Data master, Ekspor data, Pengaturan, Log audit.',
    'Kritis',
  ),
  C(
    'SP',
    'SPV',
    'Halaman Manager dibuka lewat alamat langsung',
    'Ketik /dasbor/pengaturan, /dasbor/master, /dasbor/audit, /dasbor/ekspor di peramban.',
    'Halaman 403 yang jelas dengan tombol kembali; tidak ada datanya.',
    'Kritis',
  ),
  C(
    'SP',
    'SPV',
    'Akun: hanya DA',
    'Di Pengguna coba membuat akun. Pilihan peran.',
    'Hanya bisa membuat dan mengubah akun DA; tidak bisa menjadikan siapa pun Manager atau SPV, dan tidak bisa mengubah akun Manager atau SPV.',
    'Kritis',
  ),
  C(
    'SP',
    'SPV',
    'Cek stok toko',
    'Stok toko, Cek stok toko, pilih toko, isi sisa stok beberapa produk (satu sengaja 0 atau 1), centang "Sarankan restock ke Guardian", simpan.',
    'Hitungan tersimpan dengan jam diambil dan dicatat. Manager langsung melihat toko itu berstatus Perlu restock. Tidak ada stok yang ditambah atau dikurangi (hanya pembacaan).',
    'Tinggi',
  ),
  C(
    'SP',
    'SPV',
    'SPV tidak bisa mengubah KPI atau hari libur',
    'Buka KPI dan target, Hari libur.',
    'Hanya lihat; tidak ada tombol tambah atau ubah.',
    'Tinggi',
  ),

  // ---- MG
  C(
    'MG',
    'Manager',
    'Langkah awal di Ringkasan',
    'Buka Ringkasan pertama kali.',
    'Panel Langkah awal: Buat KPI dan target, DA masuk pertama kali (x dari 4), Penjualan pertama. Langkah selesai bertanda centang; panel hilang bila semua selesai.',
    'Sedang',
  ),
  C(
    'MG',
    'Manager',
    'Buat KPI dan target',
    'KPI dan target, KPI baru: pilih metrik dan periode, simpan (muncul pertanyaan konfirmasi). Tambah target untuk semua DA, lalu satu target khusus satu DA.',
    'KPI tampil Aktif dengan tanggal mulai. Target khusus DA mengalahkan target semua DA. Perubahan berlaku mulai tanggal yang dipilih, periode lalu tidak berubah. Riwayat versi tersedia.',
    'Kritis',
  ),
  C(
    'MG',
    'Manager',
    'Halaman Capaian',
    'Setelah ada penjualan dan KPI, buka Capaian dan ganti periode, bulan, wilayah, urutan.',
    'Skor tiap DA dan status (merah di bawah 70 persen, hijau mulai 100 persen, kuning di antaranya) dengan ikon dan kata. Rincian per KPI terbuka.',
    'Tinggi',
  ),
  C(
    'MG',
    'Manager',
    'Tandai hari tidak bekerja',
    'Hari libur, pilih DA dan tanggal, beri alasan, Tandai. Lalu hapus tanda (ada konfirmasi).',
    'Tanda muncul di tabel bulan itu. Target proporsional memperhitungkan hari itu. Hapus meminta konfirmasi lalu muncul "Tanda dihapus".',
    'Sedang',
  ),
  C(
    'MG',
    'Manager',
    'Kelola pengguna',
    'Pengguna: buat DA baru (wilayah wajib), Ubah nama, Nonaktifkan lalu Aktifkan lagi.',
    'Kata sandi sementara tampil sekali. Akun nonaktif tidak bisa masuk dan semua perangkatnya keluar. Aksi lain ada di menu titik tiga di tiap baris.',
    'Tinggi',
  ),
  C(
    'MG',
    'Manager',
    'Ganti nama SPV sementara',
    'Ubah "John Doe" menjadi nama SPV yang sebenarnya.',
    'Nama berubah di daftar, sidebar dan log; nama pengguna login tidak otomatis berubah (info ke SPV bila perlu).',
    'Sedang',
  ),
  C(
    'MG',
    'Manager',
    'Data master: wilayah, outlet, produk',
    'Tambah outlet baru, ubah jam buka, nonaktifkan produk, impor CSV kecil.',
    'Perubahan tampil, ada pemeriksaan sebelum simpan untuk impor. Data master tidak bisa diubah SPV.',
    'Sedang',
  ),
  C(
    'MG',
    'Manager',
    'Pengaturan',
    'Pengaturan: ubah satu ambang (misal merah di bawah 60), Simpan Pengaturan (konfirmasi). Atur ulang ke bawaan.',
    'Perubahan berlaku di warna Capaian dan tercatat di Log audit. Tombol Simpan mati bila tidak ada perubahan.',
    'Sedang',
  ),
  C(
    'MG',
    'Manager',
    'Koreksi penjualan DA',
    'Penjualan: pilih transaksi DA, koreksi atau batalkan dengan alasan.',
    'Wajib alasan; transaksi lama tetap ada bertanda batal, penggantinya baru; tercatat di Log audit dengan siapa dan kapan.',
    'Tinggi',
  ),
  C(
    'MG',
    'Manager',
    'Verifikasi dengan laporan Guardian',
    'Verifikasi, impor berkas laporan Guardian (contoh di docs/contoh_laporan_guardian*.xlsx atau laporan asli), periksa pencocokan outlet dan produk, konfirmasi.',
    'Hasil per outlet dan produk: SESUAI, MELEBIHI, TIDAK ADA DI LAPORAN. Layar menyatakan bahwa ini membatasi klaim, bukan membuktikan. Nama yang meragukan meminta pilihan Manager. Bulan menjadi Final setelah dikonfirmasi.',
    'Tinggi',
  ),
  C(
    'MG',
    'Manager',
    'Perlu dilihat (tanda anomali)',
    'Buka Perlu dilihat, tandai Dilihat atau Abaikan.',
    'Tanda hanya untuk dilihat, bukan hukuman. Abaikan tidak memakai dialog dan ada tombol Urungkan.',
    'Sedang',
  ),
  C(
    'MG',
    'Manager',
    'Log audit',
    'Log audit setelah beberapa tindakan di atas.',
    'Setiap perubahan, koreksi, impor, ekspor, dan masuk gagal tercatat dengan waktu dan pelaku. Tidak ada cara mengubah atau menghapus entri.',
    'Tinggi',
  ),

  // ---- DT
  C(
    'DT',
    'Manager',
    'Angka Ringkasan sama dengan log penjualan',
    'Catat total unit di Ringkasan (periode bulan ini). Bandingkan dengan jumlah unit di Penjualan (log) dan ekspor log-penjualan.',
    'Angkanya sama (penjualan yang dibatalkan tidak dihitung).',
    'Kritis',
  ),
  C(
    'DT',
    'Manager',
    'Angka DA sama dengan angka Manager',
    'Bandingkan "Unit terjual" di Hari Ini DA dengan baris DA itu di Peringkat DA (periode Hari ini).',
    'Sama.',
    'Kritis',
  ),
  C(
    'DT',
    'Manager',
    'Filter dan halaman 20 baris',
    'Penjualan atau Pengguna dengan banyak baris; ganti periode (7 hari, Bulan ini, Rentang bebas) dan Wilayah, Outlet, DA.',
    'Maksimal 20 baris per halaman dengan nomor halaman dan rentang "Menampilkan x sampai y dari z". Filter berlaku seketika dan ikut di alamat halaman.',
    'Sedang',
  ),
  C(
    'DT',
    'Manager',
    'Ekspor Excel dan CSV',
    'Ekspor data: unduh satu berkas Excel semua data, lalu satu jenis sebagai Excel dan CSV. Buka di Excel.',
    'Kepala tabel hijau dan terbeku, ada filter, angka berformat, lembar Info berisi pembuat, waktu, periode. CSV terbaca benar (huruf dan angka). Tiap unduhan tercatat di Log audit.',
    'Tinggi',
  ),
  C(
    'DT',
    'SPV',
    'SPV dan data pribadi',
    'Ekspor (dari tombol Ekspor di Ringkasan atau Data traffic) sebagai SPV.',
    'Log penjualan SPV tanpa nama dan nomor pelanggan; data pelanggan dan akun tidak tersedia.',
    'Kritis',
  ),
  C(
    'DT',
    'Manager',
    'Cetak halaman',
    'Buka Capaian atau Penjualan, tekan Ctrl P.',
    'Pratinjau memuat logo, nama pencetak dan waktu; tanpa menu, filter, tombol; kartu tidak terpotong.',
    'Sedang',
  ),
  C(
    'DT',
    'Manager',
    'Grafik dan keadaan kosong',
    'Lihat Ringkasan saat masih kosong dan setelah ada penjualan; ganti Harian, Mingguan, Bulanan.',
    'Kosong: penjelasan, bukan grafik kosong. Ada data: garis lurus, hari berjalan putus-putus dengan catatan "Masih berjalan"; batang bulan dengan nilai.',
    'Sedang',
  ),
  C(
    'DT',
    'Manager',
    'Data traffic dan stok toko di dashboard',
    'Buka Data traffic dan Stok toko setelah DA dan SPV mengisi.',
    'Corong datang, disapa, melihat-lihat, membeli dengan persentase; selisih angka kasir ditandai. Stok toko menampilkan status Perlu restock, Menipis, Belum dicek, Aman.',
    'Sedang',
  ),

  // ---- KM
  C(
    'KM',
    'BA',
    'DA tidak bisa membuka dashboard',
    'Login DA, ketik /dasbor di peramban.',
    'Ditolak (403 atau dialihkan); tidak ada data dashboard.',
    'Kritis',
  ),
  C(
    'KM',
    'Manager',
    'Tanpa login tidak ada data',
    'Di jendela samaran buka /ba, /dasbor, /dasbor/pengguna.',
    'Semua dialihkan ke halaman masuk.',
    'Kritis',
  ),
  C(
    'KM',
    'Manager',
    'Ganti kata sandi mengeluarkan perangkat lain',
    'Masuk di dua peramban dengan akun yang sama. Ganti kata sandi di satu.',
    'Peramban lain harus masuk ulang.',
    'Tinggi',
  ),
  C(
    'KM',
    'Manager',
    'Perangkat yang sedang masuk',
    'Akun, daftar perangkat, keluarkan satu perangkat.',
    'Perangkat itu langsung keluar.',
    'Sedang',
  ),
  C(
    'KM',
    'Semua',
    'Teks bebas tidak berjalan sebagai skrip',
    'Isi nama pelanggan atau alasan dengan <b>tebal</b> dan <script>alert(1)</script>.',
    'Tampil sebagai teks apa adanya, tidak ada kotak peringatan, tidak ada format.',
    'Tinggi',
  ),
  C(
    'KM',
    'Admin',
    'Header keamanan',
    'Jalankan bash docker/ops/doctor.sh di server.',
    'Semua OK: HSTS, Content-Security-Policy, tanpa X-Powered-By, sertifikat berlaku, port 3000 dan basis data tidak terbuka.',
    'Kritis',
  ),
  C(
    'KM',
    'Admin',
    'Port dari luar',
    'Dari komputer di luar jaringan, pindai port 3000, 5432, 22 server (misal nmap atau situs pemindai port).',
    'Hanya 80 dan 443 yang terbuka (jalur Caddy) atau tidak ada (Tunnel). 22 hanya dari VPN.',
    'Kritis',
  ),
  C(
    'KM',
    'Manager',
    'Data pelanggan',
    'Bandingkan tampilan nomor HP di DA (disamarkan), SPV (tidak ada), Manager (lengkap) dan Log audit (tidak memuat nomor).',
    'Sesuai peran.',
    'Tinggi',
  ),

  // ---- UI
  C(
    'UI',
    'Semua',
    'Tema terang dan gelap',
    'Bergantian tema (ponsel: tombol di pojok atas; laptop: sakelar Mode gelap di bawah logo).',
    'Berubah halus tanpa memuat ulang, pilihan diingat. Semua teks terbaca di kedua tema, tidak ada warna yang bertabrakan.',
    'Sedang',
  ),
  C(
    'UI',
    'Manager (laptop)',
    'Tanpa header di laptop',
    'Buka dashboard di laptop.',
    'Tidak ada bilah di atas; sakelar tema dan "Cari halaman" di bawah logo, Akun di daftar menu, nama dan peran di dasar menu.',
    'Sedang',
  ),
  C(
    'UI',
    'Manager',
    'Cari halaman (Ctrl K)',
    'Tekan Ctrl K, ketik "kpi", Enter.',
    'Terbuka KPI dan target. Esc menutup.',
    'Sedang',
  ),
  C(
    'UI',
    'Semua',
    'Dropdown dan kalender',
    'Pakai pilihan Wilayah/Outlet dan pemilih tanggal (Hari libur, Rentang bebas) dengan sentuhan dan papan ketik.',
    'Daftar bisa dicari bila panjang; di ponsel muncul dari bawah; kalender Senin awal pekan, tanggal di luar batas mati.',
    'Sedang',
  ),
  C(
    'UI',
    'Semua',
    'Huruf dan kerapian',
    'Periksa judul, label, angka di tabel dan kartu di beberapa halaman.',
    'Judul Poppins, teks Quicksand, angka sejajar di kolom, tidak ada teks terpotong atau saling menimpa.',
    'Sedang',
  ),
  C(
    'UI',
    'Semua',
    'Memuat dan keadaan kosong',
    'Perhatikan saat halaman dimuat dan saat tidak ada data.',
    'Ada kerangka muat sebelum isi, bilah tipis di atas saat berpindah halaman, setiap daftar kosong menjelaskan langkah berikutnya.',
    'Sedang',
  ),
  C(
    'UI',
    'Semua',
    'Bantuan',
    'Akun, Bantuan dan pertanyaan umum, buka satu pertanyaan.',
    'Jawaban membuka di tempat dan sesuai kenyataan layar.',
    'Sedang',
  ),
  C(
    'UI',
    'Manager (ponsel)',
    'Dashboard di ponsel',
    'Buka dashboard di ponsel 360 lebar.',
    'Tidak menggulir ke samping; tabel menggulir di dalam kartunya dengan kolom nama tetap; menu bawah dan Lainnya berfungsi.',
    'Sedang',
  ),

  // ---- KN
  C(
    'KN',
    'DA (tablet, 4G)',
    'Kecepatan buka',
    'Buka aplikasi (sudah terpasang) dengan sinyal seluler biasa, ukur dengan jam.',
    'Hari Ini tampil dalam sekitar 3 detik pertama kali dan lebih cepat setelahnya; pindah menu terasa instan.',
    'Tinggi',
  ),
  C(
    'KN',
    '4 DA bersamaan',
    'Empat DA memakai aplikasi bersamaan',
    'Keempat DA membuka hari dan mencatat penjualan pada waktu yang sama.',
    'Tidak ada yang lambat atau gagal; Manager melihat keempatnya di panel Hari ini live (diperbarui tiap 15 detik).',
    'Tinggi',
  ),
  C(
    'KN',
    'Admin',
    'Server dinyalakan ulang',
    'Restart server (sudo reboot) atau dc restart app saat tidak ada yang memakai.',
    'Aplikasi naik sendiri; DA yang sedang offline tidak kehilangan penjualan.',
    'Tinggi',
  ),
  C(
    'KN',
    'BA',
    'Sinyal naik turun',
    'Catat penjualan saat sinyal lemah.',
    'Penjualan tidak ganda dan tidak hilang; lencana menunjukkan antrean.',
    'Tinggi',
  ),

  // ---- IN
  C(
    'IN',
    'Admin',
    'Pemasangan di server',
    'Ikuti docs/DEPLOY_CEPAT.md sampai skrip install.sh selesai.',
    'Aplikasi siap, doctor.sh tanpa FAIL, alamat terbuka dari data seluler.',
    'Kritis',
  ),
  C(
    'IN',
    'Admin',
    'Cadangan harian',
    'Esok harinya lihat folder backups atau jalankan dc exec backup /ops/backup.sh.',
    'Berkas .dump baru bertanggal; doctor.sh menyatakan umur cadangan wajar.',
    'Kritis',
  ),
  C(
    'IN',
    'Admin',
    'Uji pemulihan',
    'bash docker/ops/restore-test.sh backups/NAMA.dump',
    'Pemulihan ke basis data uji berhasil dan jumlah baris wajar; data asli tidak tersentuh.',
    'Kritis',
  ),
  C(
    'IN',
    'Admin',
    'Salinan .env dan cadangan di luar server',
    'Pastikan .env tersimpan di tempat aman dan cadangan disalin ke mesin lain.',
    'Ada salinan yang bisa dibuka bila server rusak.',
    'Kritis',
  ),
  C(
    'IN',
    'Admin',
    'Perbarui aplikasi',
    'Kirim arsip kode baru, jalankan bash docker/ops/update.sh.',
    'Cadangan dibuat dulu, aplikasi naik kembali dan siap; data utuh.',
    'Tinggi',
  ),
  C(
    'IN',
    'Admin',
    'Sertifikat dan jam',
    'doctor.sh: masa berlaku sertifikat dan sinkron jam.',
    'Sertifikat lebih dari 14 hari; jam tersinkron (sesi dan masuk dengan sidik jari bergantung padanya).',
    'Tinggi',
  ),
  C(
    'R4',
    'BA',
    'Pilih shift saat mulai',
    'Mulai hari kerja, pilih outlet, jangan pilih shift. Lalu pilih Siang dan lanjut.',
    'Tombol Hitung stok awal mati sampai shift dipilih. Setelah mulai, Hari Ini menulis "shift Siang"; Riwayat juga memuat shift.',
    'Kritis',
  ),
  C(
    'R4',
    'BA',
    'Dua isian baru di Data Traffic',
    'Buka Data traffic, isi "Sudah berapa lama stok kosong" dan "Aktivitas kompetitor", simpan.',
    'Tersimpan. Manager melihat kedua isian di rincian versi Data traffic dan di ekspor Data traffic.',
    'Tinggi',
  ),
  C(
    'R4',
    'SPV',
    'Stok realtime per toko',
    'Buka Stok realtime. Lihat tabel toko, urutkan, buka rincian satu toko.',
    'Tiap toko punya total, jumlah produk habis dan menipis, dan rincian per produk (dihitung, terjual sejak, sumber, status). Catatan "angka adalah perkiraan" terbaca.',
    'Tinggi',
  ),
  C(
    'R4',
    'SPV',
    'Stok realtime ikut penjualan',
    'DA menutup hari dengan stok tertentu lalu menjual 2 pcs produk itu. Buka rincian toko itu.',
    'Stok perkiraan = hitungan terakhir dikurangi penjualan sesudahnya (penjualan yang dibatalkan tidak dihitung). Hitungan SPV yang lebih baru menggantikan hitungan DA.',
    'Tinggi',
  ),
  C(
    'R4',
    'SPV',
    'Saran pemindahan stok',
    'Stok realtime, Per produk, pilih satu produk yang habis di satu toko dan berlebih di toko lain.',
    'Muncul saran "Pindahkan N pcs dari toko A ke toko B" beserta aturannya. Tidak ada stok yang berubah.',
    'Sedang',
  ),
  C(
    'R4',
    'SPV',
    'Isi scorecard dengan foto',
    'Scorecard, Isi scorecard: pilih toko, jawab semua Ya atau Tidak, ambil foto planogram, isi traffic dan penjualan kompetitor per merek, simpan.',
    'Tersimpan dan terbuka rinciannya: jawaban, skor, foto bisa dibuka. Foto tampil utuh.',
    'Kritis',
  ),
  C(
    'R4',
    'SPV',
    'Scorecard memeriksa isian',
    'Simpan scorecard tanpa memilih toko, lalu tanpa foto planogram atau tanpa menjawab pertanyaan wajib.',
    'Pesan jelas di bawah pertanyaan yang kurang; tidak ada yang terkirim sebelum lengkap.',
    'Tinggi',
  ),
  C(
    'R4',
    'SPV',
    'Foto yang salah ditolak',
    'Coba unggah berkas bukan gambar (PDF atau teks yang diberi nama .jpg) dan foto lebih dari 10 MB.',
    'Ditolak dengan pesan; hanya JPG, PNG, atau WebP sampai 10 MB. Foto dari kamera diperkecil otomatis.',
    'Tinggi',
  ),
  C(
    'R4',
    'SPV',
    'Daftar dan rincian scorecard',
    'Scorecard: ubah periode, wilayah, outlet. Buka satu catatan.',
    'Daftar menampilkan tanggal, toko, pengisi, skor, jumlah foto; rincian memuat pertanyaan seperti saat diisi.',
    'Tinggi',
  ),
  C(
    'R4',
    'Manager',
    'Atur pertanyaan scorecard',
    'Scorecard, Atur pertanyaan: tambah satu pertanyaan Ya atau Tidak, matikan satu pertanyaan lama.',
    'SPV melihat pertanyaan baru di formulir. Catatan lama tetap memuat pertanyaan seperti saat diisi.',
    'Tinggi',
  ),
  C(
    'R4',
    'Manager',
    'Klasifikasi toko',
    'Klasifikasi toko: tambah variabel manual (misal Penjualan per hari), kelas SS, aturan "minimal 100", isi nilai satu toko di Nilai manual, buka Hasil, tekan Mengapa.',
    'Toko itu masuk kelas SS; Mengapa menunjukkan aturan dan nilai yang dilihat. Toko tanpa nilai tidak dimasukkan ke SS.',
    'Tinggi',
  ),
  C(
    'R4',
    'SPV',
    'Klasifikasi hanya dibaca',
    'Buka Klasifikasi toko sebagai SPV.',
    'Hanya hasil dan alasan; tidak ada tab Variabel, Kelas, Nilai manual.',
    'Sedang',
  ),
  C(
    'R4',
    'SPV',
    'Aktivitas',
    'Buka Aktivitas, saring Penjualan, buka satu catatan.',
    'Catatan DA dan SPV terbaru di atas, berubah sendiri tanpa memuat ulang; penyaringan bekerja.',
    'Sedang',
  ),
  C(
    'R4',
    'Superadmin',
    'Halaman Sistem',
    'Masuk sebagai Superadmin, buka Sistem: Ringkasan, Sesi masuk, Keamanan masuk, Basis data.',
    'Versi, waktu hidup, ukuran basis data, sesi aktif, akun terkunci, percobaan masuk gagal, jumlah data contoh. Tidak ada kata sandi atau rahasia yang tampil.',
    'Tinggi',
  ),
  C(
    'R4',
    'Superadmin',
    'Atur kata sandi akun',
    'Pengguna, titik tiga pada satu akun, Atur kata sandi, buat acak, simpan. Masuk sebagai akun itu.',
    'Akun itu wajib mengganti kata sandi saat masuk dan sesi lamanya berakhir. Kata sandi tidak ada di Log audit.',
    'Kritis',
  ),
  C(
    'R4',
    'Superadmin',
    'Keluarkan sesi dan buka kunci',
    'Sistem, Sesi masuk: keluarkan satu sesi. Salah kata sandi 5 kali pada satu akun DA, lalu Keamanan masuk, Buka kunci.',
    'Sesi tidak bisa mengeluarkan dirinya sendiri; sesi lain keluar. Akun terkunci muncul dan bisa masuk lagi setelah dibuka.',
    'Tinggi',
  ),
  C(
    'R4',
    'Manager',
    'Superadmin tersembunyi',
    'Masuk sebagai Manager. Cari akun Superadmin di Pengguna; buka /dasbor/sistem.',
    'Akun Superadmin tidak terlihat; /dasbor/sistem menjawab 403. Menu Sistem tidak ada.',
    'Kritis',
  ),
  C(
    'R4',
    'Semua',
    'Tema pertama terang',
    'Buka aplikasi di peramban bersih (data situs dihapus), pada perangkat yang bertema gelap.',
    'Tampil terang. Pilihan tema yang diganti sendiri diingat.',
    'Sedang',
  ),
  C(
    'R4',
    'Semua',
    'Huruf, logo, gulir, jam',
    'Periksa: huruf Poppins, tulisan Tractivity hijau di kedua tema, bilah gulir hijau, gulir halus, tombol kembali ke atas, jam, hari, tanggal di sidebar (laptop).',
    'Semua sesuai; jam menunjukkan WIB.',
    'Sedang',
  ),
  C(
    'R4',
    'Manager',
    'Baris tabel tidak bergeser',
    'Pengguna: tekan titik tiga pada beberapa baris, buka dan tutup menu.',
    'Tabel tidak bergeser atau bergetar di laptop maupun tablet.',
    'Sedang',
  ),
  C(
    'R4',
    'Semua',
    'Halaman galat memuat kontak admin',
    'Matikan sinyal atau hentikan server sebentar, muat ulang halaman. Atau buka halaman yang gagal.',
    'Ada tombol "Hubungi administrator sistem" yang membuka WhatsApp +62 857-0842-9518 di tab baru.',
    'Sedang',
  ),
  C(
    'R4',
    'Admin',
    'Akun uji dan data contoh',
    'Masuk sebagai ba.admin, spv.admin, manager.admin (kata sandi dari pnpm pilot:update). Periksa wilayah UJI SISTEM.',
    'Tiga akun bekerja sesuai perannya; data contoh QA terlihat di Stok realtime, Scorecard, Aktivitas. Sebelum produksi: pnpm purge:dummy -- --dry-run lalu tanpa --dry-run; semuanya hilang.',
    'Kritis',
  ),
  C(
    'R4',
    'Semua',
    'Teks aneh tidak merusak',
    "Ketik ' OR 1=1 --, <script> dan %_% di kotak cari Pengguna dan Stok realtime, dan di isian catatan.",
    'Tidak ada galat atau data bocor; teks tampil apa adanya.',
    'Sedang',
  ),
  // ---- R7: Revisi 6 dan 7
  C(
    'R7',
    'Semua (HP Android, Chrome)',
    'Tema terang tetap terang di peramban bertema gelap',
    'Di Chrome Android: Pengaturan, Tema, pilih Gelap, lalu aktifkan "Gelapkan konten web" (atau chrome://flags, Auto Dark Mode for Web Contents, Enabled). Buka aplikasi dengan tema terang. Ulangi di Samsung Internet dengan Mode malam.',
    'Aplikasi tetap terang dengan warna merek yang benar, tidak berubah gelap atau kusam. Ganti ke tema gelap di aplikasi: tetap gelap, tidak digelapkan dua kali. Bila ada peramban yang masih menggelapkan, catat nama dan versinya.',
    'Kritis',
  ),
  C(
    'R7',
    'Semua',
    'Mengaktifkan notifikasi dan notifikasi uji',
    'Masuk, buka Akun, bagian Notifikasi. Ketuk "Aktifkan di perangkat ini" dan izinkan di dialog peramban. Ketuk "Kirim notifikasi uji".',
    'Status berubah menjadi "Aktif di perangkat ini" dan jumlah perangkat bertambah. Notifikasi uji tiba dalam beberapa detik, juga saat aplikasi dikecilkan. Mengetuknya membuka aplikasi.',
    'Kritis',
  ),
  C(
    'R7',
    'Semua',
    'Ajakan izin di layar awal',
    'Pada perangkat yang belum pernah ditanya, masuk dan buka layar awal (Hari ini atau Ringkasan). Ketuk "Nanti saja". Muat ulang beberapa kali.',
    'Ajakan muncul sekali di layar awal, tanpa dialog peramban sebelum Anda menyetujui. Setelah "Nanti saja" tidak muncul lagi selama sekitar seminggu.',
    'Tinggi',
  ),
  C(
    'R7',
    'DA (tablet)',
    'Pengingat mulai kerja 10 menit sebelum shift',
    'Aktifkan notifikasi. Jangan buka hari. Pilih shift Pagi pada hari sebelumnya. Tunggu sampai pukul 07.50 (Middle 10.50, Siang 13.50) dengan aplikasi ditutup.',
    'Notifikasi "Sebentar lagi mulai kerja" tiba sekali, antara 07.50 dan 08.00. Mengetuknya membuka layar mulai hari. Tidak tiba bila hari sudah dibuka, bila Manager menandai hari itu libur, atau di hari mingguan yang memang tidak pernah Anda kerjakan.',
    'Kritis',
  ),
  C(
    'R7',
    'DA (tablet)',
    'Pengingat tutup hari',
    'Buka hari dengan shift Pagi, jangan tutup. Tunggu sampai pukul 17.00 dengan aplikasi ditutup.',
    'Notifikasi "Jangan lupa tutup hari" tiba sekali antara 17.00 dan 17.30. Tidak tiba bila hari sudah ditutup.',
    'Tinggi',
  ),
  C(
    'R7',
    'SPV, Manager',
    'DA belum mulai kerja',
    'Aktifkan notifikasi di akun SPV atau Manager. Pastikan satu DA tidak membuka hari. Tunggu 30 menit setelah jam shift DA itu.',
    'Notifikasi "DA belum mulai kerja" dengan nama DA tiba sekali. Mengetuknya membuka Aktivitas. Tidak tiba untuk DA yang sudah mulai atau libur.',
    'Tinggi',
  ),
  C(
    'R7',
    'SPV, Manager',
    'Temuan baru (Perlu dilihat) dan scorecard rendah',
    'Tunggu temuan baru muncul di Perlu dilihat (pekerjaan latar berjalan tiap 15 menit), atau isi scorecard dengan skor di bawah 50 persen.',
    'Notifikasi "Perlu dilihat" (satu per kumpulan temuan) atau "Scorecard rendah" dengan nama toko tiba sekali. Mengetuknya membuka halaman yang sesuai.',
    'Tinggi',
  ),
  C(
    'R7',
    'Semua',
    'Mematikan notifikasi',
    'Matikan satu saklar jenis notifikasi dan tunggu kejadiannya. Lalu ketuk "Matikan di perangkat ini".',
    'Jenis yang dimatikan tidak tiba lagi, jenis lain tetap. Setelah dimatikan di perangkat, tidak ada notifikasi sama sekali ke perangkat itu; menyalakan lagi meminta izin sekali lagi tanpa mengulang dari awal bila izin masih diberikan.',
    'Tinggi',
  ),
  C(
    'R7',
    'DA (tablet bersama)',
    'Ganti pengguna di tablet yang sama',
    'DA A mengaktifkan notifikasi lalu keluar. DA B masuk di tablet yang sama dan membuka layar awal.',
    'Setelah DA A keluar, tablet tidak menerima notifikasi DA A. Setelah DA B masuk, notifikasi uji dari akun DA B tiba di tablet itu; notifikasi DA A tidak.',
    'Tinggi',
  ),
  C(
    'R7',
    'Semua',
    'Izin ditolak dan peramban yang tidak mendukung',
    'Tolak izin pada dialog peramban, lalu buka Akun. Di iPhone atau iPad, buka dari Safari tanpa menambah ke Layar Utama.',
    'Kartu Notifikasi menjelaskan cara mengizinkan kembali (ditolak) atau cara menambah ke Layar Utama (iPhone), tanpa galat dan tanpa mengganggu bagian lain aplikasi.',
    'Sedang',
  ),
  C(
    'R7',
    'Admin',
    'Notifikasi di server',
    'Jalankan docker/ops/doctor.sh. Bila ada peringatan tanpa kunci VAPID, jalankan docker/ops/push-keys.sh --apply lalu mulai ulang aplikasi.',
    'Doctor menampilkan "push notifications: VAPID keys are set". Kartu Notifikasi tidak lagi berkata belum disiapkan.',
    'Tinggi',
  ),
  C(
    'R7',
    'SPV, Manager, Superadmin',
    'Halaman Wawasan',
    'Buka Wawasan. Ganti wilayah dan periode (3, 6, 12, 24 bulan). Pilih wilayah pembanding. Cocokkan skor terakhir sebuah toko dengan halaman Scorecard.',
    'Grafik garis, daftar pertanyaan yang sering gagal, toko menurut skor, kompetitor, traffic, dan kesehatan kunjungan tampil, berubah menurut filter, dan angkanya sama dengan halaman sumbernya. Panel skor di Ringkasan sejalan.',
    'Tinggi',
  ),
  C(
    'R7',
    'Semua peran',
    'Tampilan di berbagai ukuran layar',
    'Buka halaman utama tiap peran di HP kecil, HP besar, tablet potret dan lanskap, laptop, dan monitor besar. Putar layar.',
    'Tidak ada tombol saling menimpa, teks terpotong, atau halaman yang bergeser ke samping. Tab, tombol segmen, dan tombol halaman mudah diketuk.',
    'Tinggi',
  ),
  C(
    'R8',
    'Semua peran',
    'Istilah DA',
    'Buka menu, judul halaman, Bantuan, dan ekspor di semua peran.',
    'Tidak ada tulisan BA atau Beauty Advisor di layar yang dibaca pengguna; yang ada DA (Derma Advisor).',
    'Tinggi',
  ),
  C(
    'R8',
    'Manager',
    'Nama kita dan nama Guardian',
    'Buka Data master, toko dan produk. Lalu lakukan impor laporan Guardian bulan berjalan.',
    'Layar menampilkan nama Regenesis; nama Guardian tampil kecil di bawahnya. Pencocokan laporan Guardian memakai nama Guardian dan tidak berubah.',
    'Tinggi',
  ),
  C(
    'R8',
    'DA',
    'Catat penjualan tanpa sinyal',
    'Buka aplikasi dengan sinyal, lalu matikan sinyal (mode pesawat) dan catat dua penjualan. Nyalakan sinyal lagi.',
    'Penjualan tersimpan di tablet tanpa halaman "offline", tanda di pojok menunjukkan yang menunggu, dan kedua penjualan terkirim satu kali dengan waktu saat dicatat.',
    'Kritis',
  ),
  C(
    'R8',
    'DA',
    'Membuka aplikasi tanpa sinyal',
    'Setelah pernah membuka aplikasi dengan sinyal, matikan sinyal, tutup peramban, lalu buka lagi dari ikon.',
    'Hari Ini, Mulai hari kerja, Jual, Traffic, Selesai, dan Riwayat terbuka. Akun, Performa, dan Bantuan berkata butuh sinyal.',
    'Kritis',
  ),
  C(
    'R8',
    'DA',
    'Tablet dipakai bergantian',
    'DA pertama mencatat penjualan tanpa sinyal, keluar. DA kedua masuk di tablet yang sama dengan sinyal.',
    'Catatan DA pertama tidak terkirim atas nama DA kedua; tanda sinkron berkata menunggu pemilik akun, dan terkirim saat DA pertama masuk lagi.',
    'Tinggi',
  ),
  C(
    'R8',
    'Manager',
    'Impor laporan Guardian yang bermasalah',
    'Unggah berkas dari Excel yang disimpan sebagai CSV UTF-16 atau CSV biasa, dan satu berkas dengan bulan lain.',
    'Berkas terbaca. Bila tidak ada baris di bulan itu, pesan menyebut bulan yang dicari dan bulan yang ditemukan, bukan "tidak bisa dibaca".',
    'Tinggi',
  ),
  C(
    'R8',
    'SPV, Manager',
    'Kelas manual toko',
    'Buka Klasifikasi manual, pilih kelas sebuah toko, tulis catatan, simpan. Lihat di Klasifikasi toko, Stok realtime, dan ekspor. Lalu pilih Ikuti aturan.',
    'Kelas pilihan mengalahkan aturan di semua tempat dan diberi tanda Manual; hasil aturan tetap terlihat. Mengikuti aturan mengembalikan kelas semula.',
    'Tinggi',
  ),
  C(
    'R8',
    'Manager',
    'Periksa dampak aturan',
    'Ubah sebuah aturan kelas, tekan Periksa dampak.',
    'Muncul jumlah toko yang berubah kelas dan daftarnya; aturan baru tersimpan hanya setelah Simpan aturan.',
    'Tinggi',
  ),
  C(
    'R8',
    'Manager',
    'Tabel nilai manual dan tempel',
    'Buka Klasifikasi, tab Nilai manual. Ketik nilai di satu sel, lalu tempel blok dari spreadsheet.',
    'Sel tersimpan dengan tanda Tersimpan. Pratinjau tempel menunjukkan baris bermasalah sebelum disimpan; menempel dua kali tidak menambah apa pun.',
    'Sedang',
  ),
  C(
    'R8',
    'Manager',
    'Mengapa untuk toko tanpa nilai',
    'Tekan Mengapa untuk toko yang belum punya semua nilai, toko tanpa aturan cocok, dan toko tanpa wilayah.',
    'Dialog selalu terbuka dengan satu kalimat jawaban dan alasan per aturan, tidak pernah halaman galat.',
    'Kritis',
  ),
  C(
    'R8',
    'Manager',
    'Libur untuk semua DA',
    'Di Hari libur, pilih Libur untuk semua DA untuk satu tanggal depan dan satu tanggal yang sudah lewat.',
    'Tanggal depan ditandai untuk semua DA aktif. Tanggal lewat menolak alasan pendek dan memberi peringatan mundur; hasilnya tercatat di log audit.',
    'Tinggi',
  ),
  C(
    'R8',
    'DA',
    'Layar saat libur',
    'Tandai seorang DA libur hari ini, lalu buka aplikasinya.',
    'Tampil Hari ini libur dan Hari libur: tidak ada yang perlu diisi, tanpa pengingat. Tombol Tetap bekerja hari ini tetap membuka hari kerja.',
    'Tinggi',
  ),
  C(
    'R8',
    'SPV',
    'Libur di Aktivitas dan SPV tidak boleh mengubah',
    'Buka Aktivitas dan Hari libur sebagai SPV.',
    'Baris Libur tampil tanpa toko; halaman Hari libur hanya bisa dilihat.',
    'Sedang',
  ),
  C(
    'R8',
    'SPV',
    'Ekspor data untuk SPV',
    'Buka Ekspor data. Unduh semua (Excel) dan Log penjualan.',
    'Menu dan halaman ada. Tidak ada Pelanggan, Pengguna, KPI, Target, atau Log audit; Log penjualan tanpa nama dan nomor HP pelanggan.',
    'Tinggi',
  ),
  C(
    'R8',
    'DA',
    'Pertanyaan traffic baru',
    'Buka Traffic.',
    'Pertanyaannya "Berapa orang yang masuk ke lorong derma skincare".',
    'Tinggi',
  ),
  C(
    'R8',
    'Manager',
    'Traffic data history bukan nol',
    'Buka Data traffic untuk 1 sampai 22 November.',
    'Angka lorong tampil Tidak tersedia, bukan 0, di tabel dan corong; persentasenya hanya dari hari yang punya angkanya.',
    'Tinggi',
  ),
  C(
    'R8',
    'Semua peran',
    'Notifikasi uji di Android Chrome',
    'Di Akun, Aktifkan di perangkat ini, izinkan, lalu Kirim notifikasi uji.',
    'Kartu berkata Notifikasi push: aktif; notifikasi tiba dalam beberapa detik; bila gagal, pesan menyebut alasan yang tepat.',
    'Kritis',
  ),
  C(
    'R8',
    'Semua peran',
    'Notifikasi uji di iPhone',
    'Tambahkan aplikasi ke Layar Utama (iOS 16.4 atau lebih baru), buka dari ikon, aktifkan notifikasi, kirim uji.',
    'Notifikasi tiba. Di tab Safari biasa kartu menjelaskan perlu Layar Utama.',
    'Tinggi',
  ),
  C(
    'R8',
    'Superadmin',
    'Status push di Sistem',
    'Buka Sistem, Ringkasan, panel Notifikasi push.',
    'Status aktif, pengirim otomatis berjalan dengan waktu terakhir, jumlah perangkat dan orang, dan jumlah terkirim 24 jam.',
    'Tinggi',
  ),
  C(
    'R8',
    'Superadmin',
    'Ubah username',
    'Di Pengguna, menu baris seorang DA, Ubah username. Tulis username baru dan alasan, konfirmasi.',
    'Alasan wajib. Setelah itu DA keluar di semua perangkat dan masuk dengan username baru; sidik jari yang sudah didaftarkan tetap berlaku. Manager tidak melihat menu ini.',
    'Tinggi',
  ),
  C(
    'R8',
    'Semua peran',
    'Tabel terbaca di laptop dan tablet',
    'Buka Stok realtime (tabel Per toko), Penjualan, Pengguna, dan Log audit di layar 1366x768 dan tablet 10 inci.',
    'Nama toko tampil utuh satu atau dua baris, kolom angka ringkas, kolom terakhir terlihat dengan menggeser, kolom pertama dan judul tetap.',
    'Tinggi',
  ),
  C(
    'R8',
    'Manager',
    'Stok sebagian bukan Habis',
    'Buka Stok realtime untuk toko yang hanya punya hitungan 14 dari 31 produk.',
    'Produk tanpa hitungan tidak tampil sebagai Habis; tertulis belum dihitung atau belum masuk toko, dan tidak masuk saran pemindahan.',
    'Tinggi',
  ),
  C(
    'R8',
    'Admin server',
    'Akun peluncuran',
    'Jalankan pnpm launch:accounts (rencana), baca, lalu --apply dengan --adopt dan --credentials-out.',
    'Rencana tidak mengubah apa pun. Setelah apply: satu Superadmin, tiga Manager, satu SPV, lima DA; tabel akhir tanpa kata sandi; menjalankan lagi tidak mengubah apa pun.',
    'Kritis',
  ),
  C(
    'R8',
    'Admin server',
    'Urutan peluncuran di salinan',
    'Jalankan docs/runbooks/LAUNCH_PRODUCTION.md langkah demi langkah pada salinan basis data.',
    'Setiap langkah menghasilkan keluaran yang dijanjikan; angka pemeriksaan (31 produk, 38 hari kerja, 11 hari libur) cocok.',
    'Kritis',
  ),
  C(
    'R8',
    'DA',
    'Aktivasi akun DA di Desember',
    'Ikuti docs/runbooks/DA_ONBOARDING_DECEMBER.md untuk satu DA: aktifkan akun, masuk pertama, buka hari kerja.',
    'DA masuk, mengganti kata sandi, dan membuka hari kerja tanpa bantuan selain panduan.',
    'Tinggi',
  ),
];

const cases = RAW.map(([key, c], i) => ({
  id: `${key}-${String(RAW.slice(0, i).filter(([k]) => k === key).length + 1).padStart(2, '0')}`,
  ...c,
}));

// ---- Excel -------------------------------------------------------------------------------------
const wb = new ExcelJS.Workbook();
wb.creator = 'Tractivity';
wb.created = new Date();
const GREEN = 'FF17A57F';
const INK = 'FF04231B';
const STATUS = '"Belum diuji,Lulus,Gagal,Terblokir,Tidak berlaku"';

const guide = wb.addWorksheet('Petunjuk');
guide.columns = [{ width: 28 }, { width: 110 }];
const lines: Array<[string, string]> = [
  ['Lembar QA Pilot Tractivity', 'https://tractivity.regenesis.co.id'],
  [
    'Cara pakai',
    'Kerjakan sheet "Kasus uji" dari atas ke bawah. Isi kolom Status (Lulus, Gagal, Terblokir, Tidak berlaku), Penguji, Tanggal, dan Catatan. Kasus Kritis harus Lulus sebelum pilot dilanjutkan.',
  ],
  [
    'Akun',
    'DA: nino, desi, syafika.yahya, bobi.sakadewo, sekti. Manager: ari.sulistianti, dominico.adityo. SPV: sigit.pratomo. Superadmin: superadmin. Pemilik: andiar.rinanda.agastya. Kata sandi sementara dari administrator (berkas secrets di server); semua orang wajib menggantinya saat masuk pertama.',
  ],
  [
    'Perangkat',
    'DA: tablet Android Chrome milik perusahaan (juga coba ponsel). Manager dan SPV: laptop. Siapkan satu ponsel Android dan satu iPhone untuk uji notifikasi dan sidik jari. Pakai dua profil atau jendela samaran agar sesi tidak bertabrakan.',
  ],
  [
    'Data uji',
    'Data nyata, jadi penjualan uji akan tercatat. Tandai transaksi uji pada kolom catatan dan batalkan lewat Manager (koreksi dengan alasan "uji pilot") agar angka pilot bersih, atau reset basis data sebelum pilot resmi (minta admin).',
  ],
  [
    'Prioritas',
    'Kritis: harus lulus. Tinggi: harus lulus atau ada keputusan tertulis. Sedang: catat dan perbaiki bila sempat.',
  ],
  [
    'Temuan',
    'Catat tiap kegagalan di sheet "Temuan": langkah, hasil yang diharapkan, hasil nyata, jam kejadian (untuk dicocokkan dengan Log audit), tangkapan layar.',
  ],
  ['Ringkasan', 'Sheet "Ringkasan" menghitung sendiri jumlah per status dan per area.'],
];
lines.forEach(([a, b], i) => {
  const row = guide.addRow([a, b]);
  row.getCell(1).font = { bold: true };
  row.alignment = { vertical: 'top', wrapText: true };
  if (i === 0) row.getCell(1).font = { bold: true, size: 16 };
});

const sheet = wb.addWorksheet('Kasus uji', { views: [{ state: 'frozen', ySplit: 1 }] });
sheet.columns = [
  { header: 'No', key: 'id', width: 9 },
  { header: 'Area', key: 'area', width: 26 },
  { header: 'Peran atau perangkat', key: 'who', width: 20 },
  { header: 'Skenario', key: 'title', width: 38 },
  { header: 'Langkah', key: 'steps', width: 60 },
  { header: 'Hasil yang diharapkan', key: 'expect', width: 60 },
  { header: 'Prioritas', key: 'priority', width: 11 },
  { header: 'Status', key: 'status', width: 14 },
  { header: 'Catatan atau bukti', key: 'note', width: 34 },
  { header: 'Penguji', key: 'tester', width: 16 },
  { header: 'Tanggal', key: 'date', width: 12 },
];
for (const c of cases) sheet.addRow({ ...c, status: 'Belum diuji' });
const head = sheet.getRow(1);
head.height = 24;
head.eachCell((cell) => {
  cell.font = { bold: true, color: { argb: INK } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } };
  cell.alignment = { vertical: 'middle', wrapText: true };
});
sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 11 } };
sheet.eachRow((row, n) => {
  if (n === 1) return;
  row.alignment = { vertical: 'top', wrapText: true };
  row.getCell('status').dataValidation = { type: 'list', allowBlank: false, formulae: [STATUS] };
  row.getCell('date').numFmt = 'yyyy-mm-dd';
});
sheet.addConditionalFormatting({
  ref: `H2:H${cases.length + 1}`,
  rules: [
    {
      type: 'cellIs',
      operator: 'equal',
      formulae: ['"Lulus"'],
      priority: 1,
      style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFD3EFE3' } } },
    },
    {
      type: 'cellIs',
      operator: 'equal',
      formulae: ['"Gagal"'],
      priority: 2,
      style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFBE1E5' } } },
    },
    {
      type: 'cellIs',
      operator: 'equal',
      formulae: ['"Terblokir"'],
      priority: 3,
      style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFDEFC8' } } },
    },
  ],
});

const bugs = wb.addWorksheet('Temuan', { views: [{ state: 'frozen', ySplit: 1 }] });
bugs.columns = [
  { header: 'No', width: 6 },
  { header: 'No kasus', width: 10 },
  { header: 'Ringkasan', width: 36 },
  { header: 'Langkah mengulang', width: 50 },
  { header: 'Hasil yang diharapkan', width: 36 },
  { header: 'Hasil nyata', width: 36 },
  { header: 'Jam kejadian', width: 16 },
  { header: 'Tingkat (Kritis, Tinggi, Sedang, Rendah)', width: 22 },
  { header: 'Perangkat dan peramban', width: 22 },
  { header: 'Pelapor', width: 14 },
  { header: 'Status (Baru, Diperbaiki, Diuji ulang, Ditutup)', width: 22 },
];
bugs.getRow(1).eachCell((cell) => {
  cell.font = { bold: true, color: { argb: INK } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } };
  cell.alignment = { vertical: 'middle', wrapText: true };
});
for (let i = 2; i <= 41; i++) {
  bugs.getRow(i).getCell(1).value = i - 1;
  bugs.getRow(i).alignment = { vertical: 'top', wrapText: true };
}

const sum = wb.addWorksheet('Ringkasan');
sum.columns = [
  { width: 34 },
  { width: 10 },
  { width: 10 },
  { width: 10 },
  { width: 10 },
  { width: 14 },
  { width: 14 },
];
const hdr = sum.addRow(['Area', 'Kasus', 'Lulus', 'Gagal', 'Terblokir', 'Belum diuji', '% Lulus']);
hdr.eachCell((cell) => {
  cell.font = { bold: true, color: { argb: INK } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } };
});
const last = cases.length + 1;
Object.values(AREAS).forEach((name, i) => {
  const r = i + 2;
  sum.addRow([
    name,
    { formula: `COUNTIF('Kasus uji'!$B$2:$B$${last},A${r})` },
    { formula: `COUNTIFS('Kasus uji'!$B$2:$B$${last},A${r},'Kasus uji'!$H$2:$H$${last},"Lulus")` },
    { formula: `COUNTIFS('Kasus uji'!$B$2:$B$${last},A${r},'Kasus uji'!$H$2:$H$${last},"Gagal")` },
    {
      formula: `COUNTIFS('Kasus uji'!$B$2:$B$${last},A${r},'Kasus uji'!$H$2:$H$${last},"Terblokir")`,
    },
    {
      formula: `COUNTIFS('Kasus uji'!$B$2:$B$${last},A${r},'Kasus uji'!$H$2:$H$${last},"Belum diuji")`,
    },
    { formula: `IF(B${r}=0,0,C${r}/B${r})` },
  ]);
  sum.getCell(`G${r}`).numFmt = '0%';
});
const t = Object.keys(AREAS).length + 2;
const total = sum.addRow([
  'Total',
  ...['B', 'C', 'D', 'E', 'F'].map((c) => ({ formula: `SUM(${c}2:${c}${t - 1})` })),
  { formula: `IF(B${t}=0,0,C${t}/B${t})` },
]);
total.font = { bold: true };
sum.getCell(`G${t}`).numFmt = '0%';
sum.addRow([]);
const crit = sum.addRow([
  'Kasus Kritis yang belum Lulus',
  {
    formula: `COUNTIFS('Kasus uji'!$G$2:$G$${last},"Kritis",'Kasus uji'!$H$2:$H$${last},"<>Lulus")`,
  },
]);
crit.font = { bold: true };

await wb.xlsx.writeFile('docs/QA_PILOT_TESTING.xlsx');

// ---- Markdown ----------------------------------------------------------------------------------
const esc = (s: string) => s.replaceAll('|', '\\|');
let md = `# Lembar QA pilot Tractivity\n\nUntuk penguji pilot di https://tractivity.regenesis.co.id. Berkas untuk diisi: \`docs/QA_PILOT_TESTING.xlsx\` (kasus yang sama, dengan status, catatan, sheet Temuan dan Ringkasan). Dibuat oleh \`pnpm qa:sheet\`; ubah kasus di \`scripts/gen-qa-sheet.ts\`.\n\n`;
md += `**Akun**: DA nino, desi, syafika.yahya, bobi.sakadewo, sekti; Manager ari.sulistianti, dominico.adityo; SPV sigit.pratomo; Manager andiar.rinanda.agastya; Superadmin (kata sandi sementara dari administrator, wajib diganti saat masuk pertama).\n**Prioritas**: Kritis harus lulus; Tinggi harus lulus atau ada keputusan tertulis; Sedang dicatat.\n**Jumlah kasus**: ${cases.length} (${cases.filter((c) => c.priority === 'Kritis').length} kritis).\n\n`;
for (const name of Object.values(AREAS)) {
  md += `## ${name}\n\n| No | Peran | Skenario | Langkah | Hasil yang diharapkan | Prioritas | Lulus |\n|---|---|---|---|---|---|---|\n`;
  for (const c of cases.filter((x) => x.area === name)) {
    md += `| ${c.id} | ${esc(c.who)} | ${esc(c.title)} | ${esc(c.steps)} | ${esc(c.expect)} | ${c.priority} | [ ] |\n`;
  }
  md += '\n';
}
writeFileSync('docs/QA_PILOT_TESTING.md', md);
process.stdout.write(`QA sheet: ${cases.length} cases\n`);
