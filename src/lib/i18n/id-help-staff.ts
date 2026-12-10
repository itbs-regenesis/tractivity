/**
 * The staff part of the help page (Revision 9): one section per dashboard page, in the order of the
 * sidebar, with steps, the meaning of every column and the rule behind each number. Neutral form
 * ("Anda"). Keep it true: when a page or a rule changes, its section changes here.
 */
import type { HelpSection } from './id-help';

const MANAGER = ['MANAGER', 'SUPERADMIN'] as const;

export const helpStaff: HelpSection[] = [
  {
    id: 'dasar',
    title: 'Dasar-dasar dasbor',
    summary: 'Peran dan hak akses, menu, saringan, tabel, dan pintasan.',
    topics: [
      {
        q: 'Siapa boleh melakukan apa?',
        body: [
          {
            terms: [
              {
                term: 'DA (Derma Advisor)',
                text: 'Memakai layar DA: membuka dan menutup hari kerja dengan hitungan stok, mencatat penjualan, mengisi data traffic, melihat performa sendiri. Tidak bisa membuka dasbor.',
              },
              {
                term: 'SPV',
                text: 'Melihat semua halaman pantau dan toko, menghitung stok toko, mengisi scorecard, memilih kelas toko manual, mencatat pengiriman dan pemindahan stok, mengelola akun DA (termasuk toko kerjanya), dan mengunduh data operasional. Tidak bisa mengubah KPI, target, data master, hari libur, pengaturan, atau akun Manager dan SPV.',
              },
              {
                term: 'Manager',
                text: 'Semua yang dapat dilakukan SPV, ditambah KPI dan target, hari libur, data master, impor dan verifikasi laporan Guardian, koreksi penjualan DA, pertanyaan scorecard, penyusun klasifikasi toko, pengaturan, log audit, dan semua akun selain Superadmin.',
              },
              {
                term: 'Superadmin',
                text: 'Semua yang dapat dilakukan Manager, ditambah halaman Sistem, mengatur kata sandi dan username akun mana pun, dan mencabut sidik jari atau wajah. Akun Superadmin tidak terlihat oleh Manager.',
              },
            ],
          },
          {
            p: 'Hak akses diperiksa di server untuk setiap permintaan, bukan hanya disembunyikan di tampilan. Membuka halaman yang bukan untuk peran Anda menampilkan pesan bahwa Anda tidak punya akses.',
          },
        ],
      },
      {
        q: 'Bagaimana menu dasbor disusun?',
        body: [
          {
            terms: [
              {
                term: 'Pantau',
                text: 'Ringkasan, Capaian, Penjualan, Data traffic, Aktivitas, Stok realtime, Wawasan.',
              },
              {
                term: 'Toko',
                text: 'Stok toko, Scorecard, Kunjungan toko, Klasifikasi toko, Klasifikasi manual.',
              },
              { term: 'Kendali', text: 'Perlu dilihat, Verifikasi, KPI dan target, Hari libur.' },
              {
                term: 'Kelola',
                text: 'Data master, Pengguna, Ekspor data, Pengaturan, Log audit.',
              },
              { term: 'Sistem', text: 'Halaman Sistem (hanya Superadmin).' },
            ],
          },
          {
            p: 'Di laptop, tombol tema dan Cari halaman ada di bawah logo. Di ponsel, menu utama ada di bawah layar dan sisanya di Lainnya.',
          },
        ],
      },
      {
        q: 'Bagaimana memakai saringan (filter)?',
        body: [
          {
            terms: [
              {
                term: 'Periode',
                text: 'Hari ini, 7 hari, Bulan ini, Bulan lalu, atau Rentang bebas (pilih Dari dan Sampai). Semua tanggal memakai waktu Jakarta; minggu dimulai Senin.',
              },
              {
                term: 'Wilayah, Outlet, DA',
                text: 'Mempersempit data ke satu wilayah, toko, atau DA.',
              },
              { term: 'Atur ulang', text: 'Mengembalikan semua saringan ke bawaan.' },
            ],
          },
          {
            p: 'Saringan yang dipakai tertulis di atas tabel. Di ponsel, saringan dibuka dari tombol Filter.',
          },
        ],
      },
      {
        q: 'Bagaimana membaca dan memakai tabel?',
        body: [
          {
            list: [
              'Ketuk judul kolom untuk mengurutkan; ketuk lagi untuk membalik urutan.',
              'Satu halaman memuat 20 baris; pindah halaman di bawah tabel.',
              'Tabel yang lebar bisa digeser ke samping di dalam kotaknya. Kolom pertama tetap terlihat.',
              'Teks panjang dipotong tiga baris dengan tautan lihat selengkapnya.',
              'Menu titik tiga di ujung baris (Aksi lain untuk ...) berisi tindakan untuk baris itu.',
            ],
          },
        ],
      },
      {
        q: 'Adakah pintasan keyboard?',
        body: [
          {
            p: 'Tekan Ctrl K di laptop untuk mencari halaman atau mengganti tema. Ketik sebagian nama halaman, pilih dengan panah, lalu tekan Enter.',
          },
        ],
      },
    ],
  },
  {
    id: 'ringkasan',
    title: 'Ringkasan',
    summary: 'Gambaran penjualan semua DA untuk periode yang dipilih.',
    topics: [
      {
        q: 'Apa arti angka di bagian atas Ringkasan?',
        body: [
          {
            terms: [
              {
                term: 'Unit terjual',
                text: 'Jumlah pcs dari semua penjualan yang tidak dibatalkan di periode dan saringan itu.',
              },
              { term: 'Transaksi', text: 'Jumlah transaksi (pelanggan) yang tidak dibatalkan.' },
              { term: 'Unit per transaksi', text: 'Unit terjual dibagi transaksi.' },
              {
                term: 'Hari kerja aktif',
                text: 'Jumlah hari kerja yang dibuka dengan stok awal, beserta jumlah DA yang aktif.',
              },
              { term: 'Unit per hari aktif', text: 'Unit terjual dibagi hari kerja aktif.' },
              {
                term: 'Dibanding periode sebelumnya',
                text: 'Persen naik atau turun dibanding periode sebelumnya yang sama panjang. Belum ada pembanding bila periode sebelumnya kosong.',
              },
            ],
          },
          {
            p: 'Status data bulanan: Sementara (belum diverifikasi) artinya bulan itu belum dicocokkan dengan laporan Guardian; Final artinya laporan Guardian bulan itu sudah diimpor dan diselesaikan di halaman Verifikasi.',
          },
        ],
      },
      {
        q: 'Apa isi bagian lain di Ringkasan?',
        body: [
          {
            terms: [
              {
                term: 'Hari ini live',
                text: 'DA yang sudah membuka hari kerja hari ini (Berjalan atau Selesai), unit dan transaksi masing-masing, dan transaksi terbaru. Diperbarui sendiri.',
              },
              {
                term: 'Tren penjualan (unit)',
                text: 'Unit per hari, minggu, atau bulan (Harian, Mingguan, Bulanan). Titik terakhir yang masih berjalan belum final.',
              },
              {
                term: 'Peringkat DA, outlet, wilayah',
                text: 'Urutan menurut unit terjual di periode dan saringan itu.',
              },
              {
                term: 'Produk terlaris',
                text: 'Produk dengan unit terbanyak; Produk terlaris per outlet menampilkan 10 teratas untuk outlet yang Anda pilih.',
              },
              {
                term: 'Rata-rata unit per hari kerja aktif, tiap bulan',
                text: 'Perbandingan antar bulan yang adil walau jumlah hari kerjanya berbeda.',
              },
              {
                term: 'Langkah awal',
                text: 'Daftar hal yang perlu diselesaikan agar dasbor terisi: KPI dan target, DA yang sudah masuk, penjualan pertama. Hilang sendiri setelah selesai.',
              },
            ],
          },
          {
            p: 'Tombol Ekspor mengunduh peringkat DA, peringkat outlet, atau log penjualan untuk periode yang sedang dilihat. Setiap grafik punya Lihat sebagai tabel.',
          },
        ],
      },
    ],
  },
  {
    id: 'capaian',
    title: 'Capaian',
    summary: 'Skor setiap DA terhadap target KPI.',
    topics: [
      {
        q: 'Bagaimana melihat analisis lengkap satu DA?',
        body: [
          {
            p: 'DA tampil sebagai daftar. Ketuk baris DA (atau Lihat rincian) untuk membukanya; tutup dengan Tutup rincian di baris nama (ikut menempel di atas layar saat digulir) atau di bagian paling bawah, atau tombol Esc. Selain KPI dan targetnya, tampil analisis yang sama dengan di akun DA: nominal, unit, transaksi, hari kerja, grafik penjualan per minggu, penjualan per hari, produk terlaris, toko dengan penjualan terbanyak, event di toko pada periode itu, dan riwayat transaksi. Pilih periode di atasnya; Unduh Excel mengunduh nilai penjualan DA itu.',
          },
        ],
      },
      {
        q: 'Bagaimana membaca halaman Capaian?',
        body: [
          {
            terms: [
              {
                term: 'Periode',
                text: 'Harian (pilih tanggal), Mingguan (pilih tanggal di pekan itu, Senin sampai Minggu), Bulanan, atau Rentang tanggal.',
              },
              {
                term: 'Skor gabungan',
                text: 'Jumlah (bobot x capaian yang dibatasi) dibagi jumlah bobot, dari semua KPI DA itu. Capaian tiap KPI dihitung sampai batas atas skor saja.',
              },
              { term: 'KPI', text: 'Nama KPI yang berlaku untuk DA itu di periode itu.' },
              { term: 'Capaian', text: 'Angka yang dicapai DA, dihitung dari catatannya.' },
              {
                term: 'Target',
                text: 'Target yang berlaku. Bila beberapa target cocok, yang paling spesifik dipakai: DA di outlet, lalu DA, lalu outlet, lalu semua DA.',
              },
              { term: 'Persen', text: 'Capaian dibagi target, apa adanya (tanpa batas).' },
              {
                term: 'Status',
                text: 'Merah di bawah ambang merah, kuning sampai di bawah ambang hijau, hijau dari ambang hijau. Ambangnya di Pengaturan (bawaan 70 dan 100 persen).',
              },
            ],
          },
          {
            p: 'Urutkan menurut capaian terendah, tertinggi, atau nama. Buka satu DA untuk melihat rincian tiap KPI.',
          },
        ],
      },
      {
        q: 'Contoh menghitung skor gabungan',
        body: [
          {
            example:
              'KPI Unit terjual: target 100, capaian 120 (120 persen), bobot 2, batas 110 persen. KPI Jumlah transaksi: target 50, capaian 40 (80 persen), bobot 1. Skor = (2 x 110 + 1 x 80) / (2 + 1) = 100 persen. Persen Unit terjual tetap tampil 120.',
          },
        ],
      },
      {
        q: 'Mengapa DA tidak punya skor?',
        body: [
          {
            list: [
              'Belum ada KPI yang berlaku di periode itu, atau KPI belum punya target untuk DA itu (Belum ada target).',
              'Semua hari di periode itu hari libur DA, sehingga target proporsionalnya habis.',
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'penjualan',
    title: 'Penjualan dan hari kerja',
    summary: 'Log semua transaksi DA, koreksi oleh Manager, dan tindakan pada hari kerja.',
    topics: [
      {
        q: 'Apa arti kolom di tabel Penjualan?',
        body: [
          {
            terms: [
              {
                term: 'Waktu',
                text: 'Waktu transaksi, dalam waktu Jakarta.',
              },
              { term: 'DA dan Outlet', text: 'Siapa yang mencatat dan di toko mana.' },
              { term: 'Isi transaksi', text: 'Produk dan jumlahnya.' },
              { term: 'Unit', text: 'Total pcs transaksi itu.' },
              {
                term: 'Pelanggan',
                text: 'Dicatat, Tidak berkenan dicatat, atau Tidak dicatat. Nama dan nomor HP hanya untuk Manager.',
              },
              {
                term: 'Status',
                text: 'Aktif (dihitung), Dibatalkan (tidak dihitung, dengan alasannya), atau Koreksi (pengganti transaksi yang dikoreksi).',
              },
            ],
          },
          { p: 'Centang Tampilkan yang dibatalkan untuk ikut melihat transaksi yang dibatalkan.' },
        ],
      },
      {
        q: 'Bagaimana Manager membatalkan, mengoreksi, atau menambah transaksi?',
        body: [
          {
            steps: [
              'Batalkan: buka menu baris, pilih Batalkan, tulis alasan, lalu Ya, batalkan. Transaksi tidak dihitung lagi.',
              'Koreksi: pilih Koreksi, ubah produk atau jumlahnya, tulis alasan, lalu Simpan koreksi. Transaksi lama dibatalkan dan transaksi pengganti dibuat; keduanya tercatat.',
              'Tambah: ketuk Tambah transaksi, pilih DA dan tanggal hari kerjanya (Cari hari kerja), isi produk dan alasan, lalu Tambah transaksi. Bisa juga untuk hari kerja yang sudah ditutup.',
            ],
          },
          {
            note: 'Penjualan tidak pernah dihapus. Setiap pembatalan, koreksi, dan tambahan tercatat di log audit beserta alasannya.',
          },
        ],
      },
      {
        q: 'Apa tindakan Manager pada hari kerja DA?',
        body: [
          {
            terms: [
              {
                term: 'Buka kembali',
                text: 'Hari yang sudah ditutup dibuka lagi supaya DA bisa menghitung ulang stok akhir dan menutupnya lagi.',
              },
              {
                term: 'Tutup atas nama DA',
                text: 'Untuk DA yang lupa menutup hari. Hari ditutup tanpa hitungan stok akhir; penjualan tidak berubah. Alasan wajib.',
              },
              {
                term: 'Koreksi stok',
                text: 'Mengubah atau menambah hitungan stok awal dan akhir sebuah hari kerja, dengan alasan.',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'traffic-staff',
    title: 'Data traffic',
    summary: 'Pengunjung toko, approach DA, dan pembelian, per hari kerja.',
    topics: [
      {
        q: 'Bagaimana membaca halaman Data traffic?',
        body: [
          {
            p: 'Bagian atas adalah corong Dari datang sampai membeli: Datang ke toko, Di-approach DA, Masuk lorong derma skincare, dan Membeli Uriage, masing-masing dengan persen dari yang datang. Membeli Uriage dihitung dari penjualan DA, bukan diketik.',
          },
          {
            terms: [
              { term: 'Tanggal, DA, Outlet', text: 'Hari kerja yang dilaporkan.' },
              {
                term: 'Datang, Di-approach, Masuk lorong',
                text: 'Angka versi terbaru yang disimpan DA hari itu.',
              },
              {
                term: 'Tidak tersedia',
                text: 'Data history sebelum 23 November tidak menanyakan angka lorong. Ini bukan nol dan tidak ikut dijumlahkan.',
              },
              {
                term: 'Menurut kasir',
                text: 'Transaksi Uriage menurut kasir Guardian, diketik DA (boleh kosong).',
              },
              { term: 'Catatan DA', text: 'Jumlah transaksi dari catatan penjualan DA hari itu.' },
              {
                term: 'Selisih',
                text: 'Cocok, Kasir lebih banyak n (ada penjualan yang mungkin tidak dicatat DA), atau Catatan DA lebih banyak n.',
              },
              {
                term: 'Lama stok kosong, Aktivitas kompetitor, Pilihan kompetitor',
                text: 'Isian bebas dan pilihan yang diketuk DA.',
              },
              {
                term: 'Terlambat',
                text: 'Dikirim dari tablet yang sempat offline. Waktu Diambil adalah saat DA mencatat.',
              },
              {
                term: 'Versi',
                text: 'Berapa kali DA menyimpan. Buka Rincian untuk melihat setiap versi.',
              },
            ],
          },
          {
            p: 'Hari kerja yang belum diisi DA tertulis jumlahnya dan tidak ikut dihitung. Unduh data traffic dari tombol di atas tabel.',
          },
        ],
      },
    ],
  },
  {
    id: 'kalender',
    title: 'Kalender event',
    summary: 'Event dan promo Guardian per toko, untuk menjelaskan naik turunnya penjualan.',
    topics: [
      {
        q: 'Bagaimana mencatat event?',
        body: [
          {
            steps: [
              'Buka Pantau lalu Kalender event. Klik atau ketuk tanggalnya, atau tombol Tambah event.',
              'Isi Nama event serta Tanggal mulai dan selesai (paling lama 62 hari).',
              'Centang toko satu per satu atau Pilih semua yang tampil (bisa disaring wilayah).',
              'Pilih Jenis promosi dan tambahkan Catatan bila perlu.',
              'Jenis Lainnya wajib diberi nama. Jenis Diskon meminta persen setiap produk aktif; pakai Isi massal untuk mengisi sekaligus.',
              'Simpan event.',
            ],
          },
          {
            p: 'Untuk melihat rincian, klik nama event (di tablet: ketuk tanggalnya lalu nama event). Ikon pensil mengubah, ikon tempat sampah menghapus. Bila satu tanggal punya lebih dari dua event, klik +n lagi.',
          },
          {
            p: 'DA juga bisa mencatat event untuk toko kerjanya sendiri. SPV, Manager, dan Superadmin bisa mengubah atau menghapus event mana pun; DA hanya miliknya. Event yang dihapus tidak tampil lagi dan tercatat di log audit. Event tidak pernah mengubah harga, penjualan, KPI, atau target.',
          },
        ],
      },
    ],
  },
  {
    id: 'aktivitas',
    title: 'Aktivitas',
    summary: 'Semua catatan DA dan SPV, terbaru di atas, diperbarui sendiri.',
    topics: [
      {
        q: 'Apa isi halaman Aktivitas?',
        body: [
          {
            p: 'Catatan DA dan SPV dalam 14 hari terakhir: Hari kerja dibuka (dengan shift dan jumlah produk yang dihitung), Hari kerja ditutup (unit dan transaksi), Penjualan, Data Traffic, Kunjungan stok, Scorecard, dan Libur. Halaman memperbarui diri tiap beberapa detik.',
          },
          {
            terms: [
              { term: 'Waktu', text: 'Saat catatan dibuat.' },
              { term: 'Siapa', text: 'DA atau SPV yang mencatat.' },
              { term: 'Toko', text: 'Toko tempat catatan dibuat.' },
              {
                term: 'Catatan',
                text: 'Ringkasan isinya. Ketuk Buka untuk ke halaman rinciannya.',
              },
            ],
          },
          { p: 'Saring menurut Jenis catatan atau Wilayah.' },
        ],
      },
    ],
  },
  {
    id: 'stok-realtime',
    title: 'Stok realtime',
    summary: 'Perkiraan stok setiap toko saat ini, dan saran pemindahan stok.',
    topics: [
      {
        q: 'Dari mana angka Stok perkiraan?',
        body: [
          {
            p: 'Tidak ada yang mengetik angka Stok perkiraan. Angka itu dihitung setiap kali halaman dibuka, per toko dan per produk:',
          },
          {
            example:
              'Stok perkiraan = Dihitung - Terjual sejak itu + Masuk dan keluar sejak itu (paling kecil 0).',
          },
          {
            terms: [
              {
                term: 'Dihitung',
                text: 'Hitungan terbaru produk itu di toko itu, siapa pun yang menghitung: stok awal DA saat membuka hari, stok akhir DA saat menutup hari, atau hitungan SPV di halaman Stok toko. Yang dipakai adalah yang paling baru.',
              },
              {
                term: 'Terjual sejak itu',
                text: 'Unit produk itu yang dijual DA di toko itu setelah waktu hitung. Penjualan yang dibatalkan tidak dihitung.',
              },
              {
                term: 'Masuk dan keluar sejak itu',
                text: 'Pengiriman masuk (tambah) dan pemindahan antar toko (tambah di toko tujuan, kurang di toko asal) yang dicatat setelah waktu hitung.',
              },
            ],
          },
          {
            example:
              'SPV menghitung 10 pcs Eau Thermale 50ml di toko A pada Senin pukul 10.00. Sesudahnya DA menjual 3 pcs, dan Selasa dicatat pemindahan 5 pcs dari toko A ke toko B. Stok perkiraan toko A = 10 - 3 - 5 = 2 pcs (Menipis bila batas menipis 3).',
          },
          {
            note: 'Barang yang datang atau pindah tanpa dicatat tidak terlihat. Hitungan berikutnya di toko itu selalu membetulkan angkanya. Hitungan yang lebih tua dari 60 hari tidak dipakai.',
          },
        ],
      },
      {
        q: 'Apa arti kolom tampilan Per toko?',
        body: [
          {
            terms: [
              { term: 'Toko, Wilayah, Kelas', text: 'Toko, wilayahnya, dan kelas klasifikasinya.' },
              {
                term: 'Total stok',
                text: 'Jumlah stok perkiraan semua produk yang sudah dihitung.',
              },
              {
                term: 'Produk terhitung',
                text: 'Berapa produk yang punya hitungan, dari semua produk aktif, misalnya 14/31. Produk yang belum pernah dihitung tidak dianggap Habis: stoknya belum diketahui.',
              },
              { term: 'Habis', text: 'Jumlah produk dengan stok perkiraan 0.' },
              {
                term: 'Menipis',
                text: 'Jumlah produk dengan stok perkiraan 1 sampai batas menipis (Pengaturan, bawaan 3).',
              },
              {
                term: 'Terjual 14 hari',
                text: 'Unit terjual di toko itu dalam 14 hari terakhir, tanda toko cepat atau lambat.',
              },
              {
                term: 'Hitungan tertua',
                text: 'Waktu hitung paling lama di antara produk toko itu. Makin lama, makin perlu dihitung ulang.',
              },
              { term: 'Rincian', text: 'Membuka tabel per produk untuk toko itu.' },
            ],
          },
          {
            p: 'Kartu di atas: Toko dipantau, Toko dengan stok habis, Produk habis, dan Produk menipis (semua toko di saringan).',
          },
        ],
      },
      {
        q: 'Apa arti kolom di Rincian stok sebuah toko?',
        body: [
          {
            terms: [
              { term: 'Produk, Range', text: 'Produk dan kelompok range-nya.' },
              {
                term: 'Stok perkiraan',
                text: 'Dihitung - Terjual sejak itu + Masuk dan keluar sejak itu.',
              },
              { term: 'Dihitung', text: 'Angka hitungan terbaru.' },
              { term: 'Terjual sejak itu', text: 'Unit terjual setelah hitungan itu.' },
              {
                term: 'Masuk dan keluar sejak itu',
                text: 'Hasil bersih pengiriman dan pemindahan setelah hitungan itu.',
              },
              { term: 'Waktu hitung', text: 'Kapan hitungan itu dibuat.' },
              {
                term: 'Sumber',
                text: 'DA, stok awal; DA, stok akhir; atau SPV, kunjungan.',
              },
              {
                term: 'Status',
                text: 'Habis (0), Menipis (sampai batas menipis), atau Aman.',
              },
            ],
          },
          {
            p: 'Produk diurutkan dari stok paling sedikit. Di bawahnya tertulis berapa produk yang belum dihitung di toko itu.',
          },
        ],
      },
      {
        q: 'Bagaimana memakai tampilan Per produk dan saran pemindahan?',
        body: [
          {
            steps: [
              'Pilih Cara melihat: Per produk, lalu Pilih produk.',
              'Tabel menunjukkan produk itu di semua toko: di mana habis, menipis, atau berlebih.',
              'Saran pemindahan stok menulis Pindahkan n pcs dari toko asal ke toko tujuan.',
              'Bila pemindahan dilakukan, ketuk Catat pemindahan ini supaya angka kedua toko ikut berubah.',
            ],
          },
          {
            p: 'Aturan saran: toko pemberi adalah toko yang stoknya berlebih dan penjualannya lambat; toko pemberi selalu menyisakan yang lebih besar antara dua kali batas menipis dan penjualan produk itu selama 14 hari. Ini saran saja; keputusan tetap pada Anda.',
          },
        ],
      },
      {
        q: 'Bagaimana mencatat pengiriman atau pemindahan stok?',
        body: [
          {
            steps: [
              'Di Stok realtime, ketuk Catat pengiriman atau pemindahan.',
              'Pilih Jenis: Pengiriman masuk (barang datang ke satu toko) atau Pemindahan antar toko (dari satu toko ke toko lain).',
              'Pilih toko penerima, atau Dari toko dan Ke toko.',
              'Tambahkan produk dan jumlahnya (Tambah produk untuk baris berikutnya). Catatan boleh diisi, misalnya kiriman Guardian tanggal 12.',
              'Ketuk Simpan catatan.',
            ],
          },
          {
            p: 'SPV, Manager, dan Superadmin bisa mencatatnya. Ini hanya catatan jumlah barang: tidak ada pesanan, harga, atau persetujuan. Daftar Pengiriman dan pemindahan terbaru menunjukkan Waktu, Jenis, Dari, Ke, Produk, Jumlah, dan Dicatat oleh.',
          },
        ],
      },
    ],
  },
  {
    id: 'stok-toko',
    title: 'Stok toko (hitungan SPV)',
    summary: 'SPV menghitung stok di rak toko saat berkunjung.',
    topics: [
      {
        q: 'Bagaimana menghitung stok toko?',
        body: [
          {
            steps: [
              'Buka Stok toko lalu ketuk Cek stok toko (atau Hitung stok dari Kunjungan toko).',
              'Pilih toko (saring wilayah bila perlu).',
              'Isi Sisa setiap produk yang Anda hitung. Produk yang dikosongkan tidak dicatat, jadi isi 0 untuk yang benar-benar kosong. Mulai dari hitungan terakhir mengisi angka terakhir sebagai awal.',
              'Centang Sarankan restock ke Guardian bila toko perlu dikirimi barang, dan tulis Catatan bila perlu.',
              'Ketuk Simpan hitungan. Manager langsung melihatnya, dan Stok realtime memakai hitungan ini.',
            ],
          },
          {
            note: 'Tanpa sinyal, isian tetap di layar; simpan lagi saat sinyal kembali. Hitungan yang sudah disimpan tidak diubah: hitung lagi untuk memperbaruinya.',
          },
        ],
      },
      {
        q: 'Apa arti status tiap toko di Stok toko?',
        body: [
          {
            terms: [
              { term: 'Perlu restock', text: 'SPV menyarankan minta restock ke Guardian.' },
              {
                term: 'Stok menipis',
                text: 'Ada produk dengan sisa sampai batas menipis (bawaan 3 unit).',
              },
              { term: 'Aman', text: 'Dicek belum lama dan tidak ada yang menipis.' },
              {
                term: 'Sudah lama',
                text: 'Hitungan terakhir lebih tua dari batas di Pengaturan (bawaan 14 hari).',
              },
              { term: 'Belum pernah dicek', text: 'Belum ada SPV yang menghitung toko itu.' },
            ],
          },
          {
            p: 'Riwayat pengecekan menunjukkan setiap hitungan: Dihitung (saat menghitung), Dicatat (saat diterima server), siapa, dan produk yang menipis. Lihat hitungan membuka angkanya.',
          },
        ],
      },
    ],
  },
  {
    id: 'kunjungan',
    title: 'Kunjungan toko',
    summary: 'Daftar toko yang perlu dikunjungi SPV, dari yang paling mendesak.',
    topics: [
      {
        q: 'Bagaimana halaman Kunjungan toko menentukan toko yang perlu dikunjungi?',
        body: [
          {
            p: 'Setiap toko aktif diperiksa dengan tiga aturan. Satu toko bisa kena lebih dari satu:',
          },
          {
            terms: [
              {
                term: 'Ada yang habis',
                text: 'Minimal satu produk berstatus Habis di Stok realtime.',
              },
              {
                term: 'Stok lama tidak dihitung',
                text: 'Belum ada hitungan SPV (Stok toko) dalam 14 hari terakhir. Hitungan DA tidak dihitung untuk aturan ini.',
              },
              {
                term: 'Lama tidak dinilai',
                text: 'Belum ada scorecard untuk toko itu dalam 30 hari terakhir.',
              },
            ],
          },
          {
            p: 'Urutan: toko dengan peringatan terbanyak di atas, lalu kelas toko tertinggi. Toko tanpa peringatan tertulis Semua aman.',
          },
        ],
      },
      {
        q: 'Apa arti kolom dan tombolnya?',
        body: [
          {
            terms: [
              { term: 'Toko, Wilayah, Kelas', text: 'Toko, wilayah, dan kelas klasifikasinya.' },
              { term: 'Perlu', text: 'Peringatan yang berlaku untuk toko itu.' },
              {
                term: 'Hitung stok terakhir',
                text: 'Kapan SPV terakhir menghitung stok di sana (Hari ini, n hari lalu, atau Belum pernah).',
              },
              {
                term: 'Scorecard terakhir',
                text: 'Kapan toko terakhir dinilai, dengan skornya.',
              },
              {
                term: 'Tindakan',
                text: 'Hitung stok membuka formulir Stok toko; Isi scorecard membuka formulir scorecard, keduanya dengan toko itu terpilih.',
              },
            ],
          },
          {
            p: 'Kartu di atas: Toko perlu perhatian, Stok habis, Belum dihitung 14 hari, Belum dinilai 30 hari. Saran rutinitas: buka halaman ini sebelum merencanakan kunjungan minggu ini.',
          },
        ],
      },
    ],
  },
  {
    id: 'scorecard',
    title: 'Scorecard toko',
    summary: 'Penilaian SPV atas display, promosi, traffic, dan kompetitor di setiap toko.',
    topics: [
      {
        q: 'Bagaimana mengisi scorecard?',
        body: [
          {
            steps: [
              'Buka Scorecard lalu ketuk Isi scorecard (atau dari Kunjungan toko).',
              'Pilih Toko yang dinilai.',
              'Jawab setiap pertanyaan sesuai kondisi toko saat Anda berkunjung. Yang bertanda Wajib harus diisi.',
              'Ambil foto bila diminta (kamera atau galeri): JPG, PNG, atau WebP, maksimal 10 MB per foto, sampai jumlah yang ditulis di pertanyaannya.',
              'Isi tabel pilihan (misalnya penjualan kompetitor per merek menurut store manager) dan angka bila ada.',
              'Periksa Skor sementara, lalu ketuk Simpan scorecard.',
            ],
          },
          {
            note: 'Scorecard tidak bisa diubah setelah disimpan. Kalau ada yang salah, isi scorecard baru untuk toko itu; yang terbaru dipakai sebagai skor terakhir.',
          },
        ],
      },
      {
        q: 'Bagaimana skor scorecard dihitung?',
        body: [
          {
            p: 'Skor = jumlah jawaban Ya dibagi jumlah pertanyaan Ya atau Tidak yang dijawab, dalam persen. Pertanyaan teks, angka, foto, dan tabel pilihan tidak masuk skor. Scorecard tanpa pertanyaan Ya atau Tidak tertulis Tanpa skor.',
          },
          {
            example: 'Dari 8 pertanyaan Ya atau Tidak, 6 dijawab Ya: skor 6 dari 8 Ya, 75 persen.',
          },
          {
            p: 'Scorecard dengan skor di bawah 50 persen memicu notifikasi Scorecard rendah bagi yang mengaktifkannya.',
          },
        ],
      },
      {
        q: 'Apa arti kolom daftar scorecard?',
        body: [
          {
            terms: [
              { term: 'Tanggal', text: 'Tanggal kunjungan.' },
              { term: 'Toko, Wilayah', text: 'Toko yang dinilai.' },
              { term: 'Pengisi', text: 'SPV atau Manager yang mengisi.' },
              { term: 'Skor', text: 'n dari total Ya, dan persennya.' },
              { term: 'Foto', text: 'Jumlah foto yang dilampirkan.' },
              {
                term: 'Dicatat',
                text: 'Saat diterima server. Tanda terlambat berarti diisi tanpa sinyal dan terkirim belakangan.',
              },
            ],
          },
          {
            p: 'Saring dengan Dari dan Sampai. Grafik Skor scorecard per bulan menunjukkan rata-rata persen Ya tiap bulan menurut saringan. Buka sebuah scorecard untuk melihat semua jawaban dan foto; pertanyaannya adalah pertanyaan saat scorecard itu diisi.',
          },
        ],
      },
      {
        q: 'Bagaimana Manager mengatur pertanyaan scorecard?',
        body: [
          {
            steps: [
              'Buka Scorecard lalu Atur pertanyaan (hanya Manager dan Superadmin).',
              'Tambah pertanyaan: tulis Pertanyaan, pilih Bagian (atau Bagian baru), pilih Jenis jawaban, centang Wajib diisi bila perlu, tulis Petunjuk untuk pengisi, dan Nomor urut (1 paling atas).',
              'Isi pengaturan sesuai jenis: Panjang jawaban maksimal (teks), Satuan, Nilai terkecil dan terbesar (angka), Jumlah foto maksimal (foto), Baris dan Pilihan (tabel pilihan, misalnya baris merek kompetitor dan pilihan rentang penjualan).',
              'Simpan. Untuk berhenti memakai pertanyaan, ubah dan matikan Dipakai di formulir; pertanyaan tidak dihapus.',
            ],
          },
          {
            terms: [
              { term: 'Ya atau Tidak', text: 'Masuk skor.' },
              { term: 'Teks bebas', text: 'Jawaban tulisan.' },
              { term: 'Angka', text: 'Dengan satuan dan batas nilai.' },
              { term: 'Foto', text: 'Satu atau beberapa foto.' },
              { term: 'Tabel pilihan', text: 'Satu pilihan per baris, misalnya per merek.' },
            ],
          },
          {
            note: 'Jenis jawaban tidak bisa diubah setelah pertanyaan dibuat. Mengubah pertanyaan tidak mengubah scorecard lama.',
          },
        ],
      },
    ],
  },
  {
    id: 'klasifikasi',
    title: 'Klasifikasi toko',
    summary: 'Kelas setiap toko dihitung dari variabel dan aturan yang disusun Manager.',
    topics: [
      {
        q: 'Bagaimana klasifikasi toko bekerja?',
        body: [
          {
            terms: [
              {
                term: 'Variabel',
                text: 'Hal yang diukur dari sebuah toko, misalnya pengunjung per hari atau lokasi. Nilainya diketik Manager atau diukur sistem.',
              },
              {
                term: 'Kelas',
                text: 'Golongan toko, misalnya SS, S, A, B. Setiap kelas punya peringkat; angka lebih besar berarti kelas lebih tinggi. Satu kelas boleh menjadi kelas bawaan.',
              },
              {
                term: 'Aturan',
                text: 'Kumpulan syarat untuk masuk sebuah kelas, dengan cara Semua syarat (semua harus terpenuhi) atau Salah satu syarat (satu cukup).',
              },
            ],
          },
          {
            p: 'Kelas diperiksa dari peringkat tertinggi. Toko masuk kelas tertinggi yang salah satu aturannya cocok; bila tidak ada yang cocok, toko masuk kelas bawaan. Toko yang nilai variabelnya belum ada tidak dimasukkan ke kelas atas dengan tebakan. Kelas dihitung ulang setiap kali halaman dibuka dari data terbaru.',
          },
        ],
      },
      {
        q: 'Dari mana nilai variabel?',
        body: [
          {
            terms: [
              { term: 'Diketik Manager', text: 'Diisi di tab Nilai manual.' },
              {
                term: 'Rata-rata pengunjung per hari',
                text: 'Dari Data Traffic DA, rata-rata selama jumlah hari yang dipilih.',
              },
              {
                term: 'Rata-rata unit terjual per hari',
                text: 'Dari penjualan DA, rata-rata selama jumlah hari yang dipilih.',
              },
              {
                term: 'Skor scorecard terakhir',
                text: 'Persen Ya dari scorecard terbaru toko itu.',
              },
              {
                term: 'Jawaban satu pertanyaan scorecard terakhir',
                text: 'Jawaban pertanyaan yang dipilih di scorecard terbaru.',
              },
              {
                term: 'Dibaca otomatis dari data master toko',
                text: 'Nama toko, nama Guardian, kota, atau wilayah.',
              },
            ],
          },
        ],
      },
      {
        q: 'Bagaimana Manager menyusun klasifikasi?',
        body: [
          {
            steps: [
              'Tab Variabel: Tambah variabel, beri Nama, pilih Jenis nilai (Angka, Teks, Pilihan, Ya atau Tidak) dan Sumber nilai, isi Satuan atau Pilihan bila perlu, lalu Simpan.',
              'Tab Kelas dan aturan: Tambah kelas dengan Kode (1 sampai 4 huruf atau angka), Nama, dan Peringkat. Tandai satu kelas sebagai Kelas bawaan.',
              'Di setiap kelas, Tambah aturan: beri nama, pilih Cara mencocokkan, lalu Tambah syarat (Variabel, Perbandingan, Nilai).',
              'Ketuk Periksa dampak untuk melihat toko mana yang akan berubah kelas, lalu Simpan aturan.',
              'Tab Nilai manual: isi nilai variabel yang diketik. Ketik lalu Enter atau pindah kolom, nilai langsung tersimpan. Panah atas dan bawah berpindah toko. Tempel dari spreadsheet untuk banyak nilai sekaligus (kolom pertama nama toko).',
            ],
          },
          {
            example:
              'Kelas SS jika Lokasi sama dengan Mall Ciputra dan Pengunjung per hari minimal 250 (Semua syarat).',
          },
          {
            note: 'Hanya Manager dan Superadmin yang menyusun variabel, kelas, aturan, dan nilai manual. SPV bisa melihat hasilnya dan memilih kelas manual.',
          },
        ],
      },
      {
        q: 'Apa arti kolom tab Hasil?',
        body: [
          {
            terms: [
              { term: 'Toko, Wilayah', text: 'Toko yang dinilai.' },
              {
                term: 'Kelas',
                text: 'Kelas yang berlaku. Tanda Manual berarti kelas dipilih orang di Klasifikasi manual.',
              },
              {
                term: 'Aturan yang cocok',
                text: 'Aturan yang menentukan kelas itu, atau Kelas bawaan bila tidak ada yang cocok.',
              },
              {
                term: 'Alasan (Mengapa)',
                text: 'Membuka penjelasan: satu kalimat jawaban, lalu setiap aturan, syarat, nilai toko, dan apakah terpenuhi.',
              },
              {
                term: 'Hasil aturan',
                text: 'Kelas menurut aturan saja, berguna bila kelas dipilih manual.',
              },
            ],
          },
          { p: 'Jumlah toko per kelas tampil di atas tabel. Cari toko atau saring wilayah.' },
        ],
      },
    ],
  },
  {
    id: 'klasifikasi-manual',
    title: 'Klasifikasi manual',
    summary: 'Memilih kelas sebuah toko dengan tangan bila hasil aturan tidak sesuai kenyataan.',
    topics: [
      {
        q: 'Bagaimana memilih kelas toko secara manual?',
        body: [
          {
            steps: [
              'Buka Klasifikasi manual dan cari tokonya (saring wilayah, kelas, atau Hanya yang dipilih manual).',
              'Pilih kelas di kolom Kelas manual, tulis Catatan (alasan, boleh kosong), lalu Simpan.',
              'Untuk banyak toko: centang tokonya (atau Pilih semua yang tampil), pilih kelas, lalu Terapkan ke toko terpilih.',
              'Untuk kembali ke hasil aturan: pilih Ikuti aturan, atau Kembalikan ke aturan untuk toko terpilih.',
            ],
          },
          {
            p: 'Kelas manual mengalahkan hasil aturan di semua halaman dan ekspor sampai dikembalikan. Kolom Hasil aturan tetap menunjukkan kelas menurut aturan. Setiap perubahan dicatat dengan nama Anda. SPV, Manager, dan Superadmin bisa melakukannya.',
          },
        ],
      },
    ],
  },
  {
    id: 'perhatian',
    title: 'Perlu dilihat',
    summary: 'Tanda kejanggalan untuk dilihat, bukan hukuman.',
    topics: [
      {
        q: 'Apa arti setiap jenis tanda?',
        body: [
          {
            terms: [
              {
                term: 'Kemungkinan ada tambahan stok',
                text: 'Stok akhir lebih besar dari stok awal pada beberapa produk. Bisa jadi ada kiriman. Produk itu tidak dipakai dalam pemeriksaan klaim.',
              },
              {
                term: 'Klaim melebihi selisih stok',
                text: 'Penjualan yang dicatat lebih besar dari selisih stok awal dan akhir. Bisa wajar bila ada restock saat hari kerja. Produk yang tidak dihitung lengkap tidak diperiksa.',
              },
              {
                term: 'Banyak transaksi dalam jeda singkat',
                text: 'Beberapa transaksi dalam beberapa detik (jumlah dan jedanya di Pengaturan).',
              },
              {
                term: 'Transaksi di luar jam buka',
                text: 'Transaksi di luar jam buka toko, atau di luar jam wajar di Pengaturan bila toko tidak punya jam sendiri.',
              },
              {
                term: 'Sinkron tertunda',
                text: 'Transaksi terkirim jauh setelah dicatat (tablet offline lama).',
              },
              {
                term: 'Jauh di atas rata-rata DA lain',
                text: 'Unit per hari kerja jauh di atas rata-rata DA lain (sekian simpangan baku, di Pengaturan).',
              },
              {
                term: 'Hari kerja tidak ditutup',
                text: 'Hari kerja dibuka tetapi belum ditutup sampai akhir hari berikutnya.',
              },
            ],
          },
          {
            p: 'Tanda dihitung ulang otomatis setiap 15 menit. Tanda yang datanya sudah diperbaiki ditandai Selesai sendiri setelah data diperbaiki.',
          },
        ],
      },
      {
        q: 'Bagaimana menindaklanjuti tanda?',
        body: [
          {
            list: [
              'Baca penjelasannya dan periksa hari kerja atau penjualan terkait.',
              'Tandai dilihat bila sudah ditindaklanjuti; nama Anda tercatat (Dilihat oleh).',
              'Abaikan bila tanda itu wajar (misalnya memang ada kiriman).',
            ],
          },
          {
            p: 'Status: Baru, Dilihat, Diabaikan. Saring menurut status dan jenis. Tidak ada pemotongan atau hukuman otomatis dari tanda ini.',
          },
        ],
      },
    ],
  },
  {
    id: 'verifikasi',
    title: 'Verifikasi laporan Guardian',
    summary: 'Mencocokkan klaim DA dengan laporan penjualan bulanan Guardian.',
    topics: [
      {
        q: 'Apa yang dilakukan verifikasi?',
        body: [
          {
            p: 'Untuk setiap outlet, produk, dan bulan, klaim DA (penjualan yang dicatat) dibandingkan dengan jumlah di laporan Guardian. Angka Terverifikasi adalah yang lebih kecil dari keduanya.',
          },
          {
            note: 'Verifikasi membatasi klaim, tidak membuktikannya. Penjualan Guardian juga memuat pembelian tanpa peran DA. Hasilnya hanya ditampilkan, tanpa keputusan otomatis.',
          },
        ],
      },
      {
        q: 'Bagaimana mengimpor laporan Guardian?',
        body: [
          {
            steps: [
              'Buka Verifikasi, bagian Impor laporan Guardian, lalu Pilih berkas (CSV atau XLSX, maksimal 5 MB) dan Unggah.',
              'Petakan kolom: pilih Baris judul kolom, Kolom outlet, Kolom produk, Kolom jumlah, dan Kolom tanggal (opsional). Pakai templat tersimpan bila format sama dengan bulan lalu, atau Simpan pemetaan sebagai templat.',
              'Cocokkan nama: nama yang pasti sudah dicocokkan sendiri. Untuk yang Perlu konfirmasi, pilih yang sesuai lalu Konfirmasi, atau Biarkan tidak cocok. Konfirmasi diingat untuk bulan berikutnya.',
              'Selesaikan dan rekonsiliasi. Bulan itu menjadi Final.',
            ],
          },
          {
            list: [
              'Baris total (TOTAL, JUMLAH) tidak dihitung supaya tidak terhitung dua kali.',
              'Baris retur (angka negatif) dijumlahkan bersih per outlet dan produk.',
              'Bila berkas memuat beberapa bulan, hanya bulan yang dipilih yang dipakai.',
              'Format tabel pivot (produk di baris, outlet di kolom) belum didukung: ubah dulu di Excel.',
              'Mengimpor ulang bulan yang sudah Final mengganti laporan sebelumnya (status Diganti).',
            ],
          },
          { note: 'Hanya Manager dan Superadmin yang mengimpor. SPV bisa melihat hasilnya.' },
        ],
      },
      {
        q: 'Apa arti kolom hasil rekonsiliasi?',
        body: [
          {
            terms: [
              {
                term: 'Klaim',
                text: 'Unit yang dicatat DA untuk outlet dan produk itu di bulan itu.',
              },
              { term: 'Guardian', text: 'Unit di laporan Guardian.' },
              { term: 'Terverifikasi', text: 'Yang lebih kecil antara Klaim dan Guardian.' },
              {
                term: 'Selisih',
                text: 'Klaim dikurangi Terverifikasi: bagian klaim yang tidak tertutup laporan Guardian.',
              },
              { term: 'Rasio', text: 'Terverifikasi dibagi Klaim.' },
              {
                term: 'Status',
                text: 'Sesuai (klaim tidak melebihi laporan), Melebihi (klaim lebih besar dari laporan), atau Tidak ada di laporan (produk atau outlet itu tidak ada di laporan Guardian).',
              },
            ],
          },
          {
            p: 'Rasio terverifikasi per DA dan per bulan meringkas seberapa besar klaim setiap DA yang tertutup laporan Guardian.',
          },
        ],
      },
    ],
  },
  {
    id: 'kpi',
    title: 'KPI dan target',
    summary: 'Menyusun ukuran kerja DA dan target masing-masing.',
    roles: MANAGER,
    topics: [
      {
        q: 'Metrik dan periode apa yang tersedia?',
        body: [
          {
            terms: [
              {
                term: 'Unit terjual',
                text: 'Total pcs yang dijual (tidak termasuk yang dibatalkan).',
              },
              {
                term: 'Unit terjual per produk',
                text: 'Unit terjual untuk satu produk atau satu range.',
              },
              { term: 'Jumlah transaksi', text: 'Berapa pelanggan yang membeli.' },
              { term: 'Unit per transaksi', text: 'Rata-rata unit dalam satu transaksi.' },
              {
                term: 'Hari aktif',
                text: 'Jumlah hari kerja yang dibuka dengan stok awal.',
              },
              {
                term: 'Nominal transaksi (Rp)',
                text: 'Jumlah pcs dikali harga daftar produk pada tanggal penjualan. Contoh: target bulanan Rp 20.000.000 per DA. Harga diubah di Data master dan berlaku mulai hari itu. Penjualan yang diimpor dari berkas bisa menyimpan harga dari berkas itu, dan harga daftar tidak ikut berubah.',
              },
            ],
          },
          {
            p: 'Periode: Harian, Mingguan (Senin sampai Minggu), Bulanan, atau Rentang tanggal tertentu.',
          },
        ],
      },
      {
        q: 'Bagaimana membuat KPI dan target?',
        body: [
          {
            steps: [
              'Buka KPI dan target lalu KPI baru: isi Nama KPI, Metrik, Periode (dan produk atau range bila metriknya per produk), serta Berlaku mulai. Simpan.',
              'Di KPI itu, Tambah target: pilih Cakupan (Semua DA, Outlet, DA, atau DA di outlet), pilih DA atau outlet, isi Target, Bobot (bawaan 1), Batas atas skor (persen), dan centang Proporsional terhadap hari tidak bekerja bila perlu. Simpan.',
              'Salin ke DA atau outlet lain untuk memakai target yang sama. Tujuan yang sudah punya target dilewati.',
            ],
          },
          {
            terms: [
              {
                term: 'Cakupan',
                text: 'Bila beberapa target berlaku, yang paling spesifik dipakai: DA di outlet, lalu DA, lalu outlet, lalu semua DA.',
              },
              {
                term: 'Bobot',
                text: 'Bobot lebih besar berpengaruh lebih besar pada skor gabungan.',
              },
              {
                term: 'Batas atas skor',
                text: 'Capaian di atas batas tetap tampil apa adanya, tetapi dihitung sampai batas di skor gabungan.',
              },
              {
                term: 'Proporsional',
                text: 'Target dikurangi sebanding dengan hari libur DA di periode itu. Tidak berlaku untuk rasio (unit per transaksi).',
              },
            ],
          },
        ],
      },
      {
        q: 'Bagaimana mengubah atau menghentikan KPI dan target?',
        body: [
          {
            list: [
              'Ubah: perubahan berlaku mulai tanggal yang dipilih dan tidak mengubah periode yang sudah lewat. Versi yang dipakai untuk sebuah periode adalah versi yang berlaku pada akhir periode itu (atau hari ini bila periodenya belum selesai).',
              'Koreksi surut: pilih tanggal di masa lalu dan tulis alasan. Hasil periode yang sudah lewat ikut berubah dan tercatat.',
              'Nonaktifkan: KPI dan targetnya tidak berlaku mulai tanggal yang dipilih. Hasil lama tetap ada.',
              'Riwayat versi menunjukkan setiap versi KPI dan target dengan rentang tanggalnya.',
            ],
          },
          {
            note: 'Untuk KPI harian dan mingguan, mulai berlaku pada tanggal go live. Untuk KPI bulanan, mulai pada awal bulan penuh pertama supaya data history tidak ikut dinilai.',
          },
        ],
      },
    ],
  },
  {
    id: 'hari-libur',
    title: 'Hari libur',
    summary: 'Menandai hari tidak bekerja untuk satu, beberapa, atau semua DA.',
    topics: [
      {
        q: 'Bagaimana menandai hari libur?',
        body: [
          {
            steps: [
              'Buka Hari libur lalu Tandai hari tidak bekerja (Manager dan Superadmin).',
              'Pilih DA yang libur (Pilih semua DA yang tampil), atau centang Libur untuk semua DA untuk libur nasional atau cuti bersama.',
              'Pilih tanggal Dari dan Sampai, tulis Alasan (misalnya cuti tahunan), lalu Tandai.',
            ],
          },
          {
            list: [
              'Libur untuk semua DA berlaku bagi DA yang aktif hari itu; DA yang ditambahkan kemudian tidak ikut.',
              'Tanggal yang sudah lewat: alasan wajib jelas (minimal 5 huruf) karena target yang sudah berjalan ikut berubah, dan perubahannya dicatat.',
              'Hapus tanda dari baris hari libur bila salah.',
            ],
          },
        ],
      },
      {
        q: 'Apa akibat hari libur?',
        body: [
          {
            p: 'Hari libur berarti tidak ada kewajiban dan tidak ada peringatan: DA yang libur tidak diingatkan, tidak dilaporkan sebagai belum mulai, tidak menimbulkan tanda, dan tampil sebagai Libur di Aktivitas. Target yang proporsional dikurangi sebanyak hari libur. Bila DA tetap bekerja pada hari libur, kerjanya dihitung penuh dan hari itu tidak lagi mengurangi target. SPV hanya dapat melihat halaman ini.',
          },
        ],
      },
    ],
  },
  {
    id: 'wawasan',
    title: 'Wawasan',
    summary: 'Tren scorecard, kompetitor, traffic, dan kesehatan kunjungan.',
    topics: [
      {
        q: 'Apa isi halaman Wawasan?',
        body: [
          {
            terms: [
              {
                term: 'Kartu atas',
                text: 'Skor scorecard terakhir (rata-rata), Scorecard di periode, Toko dinilai, Toko perlu perhatian.',
              },
              {
                term: 'Skor scorecard per bulan',
                text: 'Rata-rata persen Ya. Garis tebal semua toko di saringan; garis putus-putus wilayah pembanding (Bandingkan dengan wilayah).',
              },
              { term: 'Skor terakhir per wilayah', text: 'Rata-rata skor terakhir tiap wilayah.' },
              {
                term: 'Pertanyaan yang paling sering gagal',
                text: 'Persen jawaban Ya per pertanyaan, dari yang terendah: apa yang perlu dibenahi di banyak toko.',
              },
              {
                term: 'Toko menurut skor terakhir',
                text: 'Jumlah scorecard, skor terakhir, dan Selisih terhadap scorecard sebelumnya di periode itu (naik, turun, tetap, baru sekali).',
              },
              {
                term: 'Aktivitas kompetitor',
                text: 'Dihitung dari pilihan yang diketuk DA di Data traffic, menurut merek, jenis, dan bulan. Satu pilihan dihitung sekali per laporan.',
              },
              {
                term: 'Traffic toko',
                text: 'Laporan traffic, pengunjung, didekati DA, masuk lorong, dan persennya.',
              },
              {
                term: 'Kesehatan kunjungan',
                text: 'Toko aman, Ada yang habis, Belum dihitung 14 hari, Belum dinilai 30 hari (aturan yang sama dengan Kunjungan toko).',
              },
            ],
          },
          { p: 'Halaman ini hanya membaca data; tidak ada yang diubah dari sini.' },
        ],
      },
    ],
  },
  {
    id: 'pengguna',
    title: 'Pengguna dan toko kerja DA',
    summary: 'Membuat dan mengelola akun, dan mengatur toko tempat setiap DA bekerja.',
    topics: [
      {
        q: 'Bagaimana membuat akun baru?',
        body: [
          {
            steps: [
              'Buka Pengguna lalu Akun baru.',
              'Isi Nama pengguna (huruf kecil, angka, titik, garis bawah, strip, atau alamat email; minimal 3 karakter), Nama lengkap, Peran, dan bila perlu Email dan Telepon. Untuk DA, Wilayah utama boleh dikosongkan.',
              'Simpan. Kata sandi sementara tampil sekali: Salin atau Salin petunjuk login, lalu berikan kepada pemiliknya lewat jalur yang aman.',
              'Untuk DA, lanjutkan dengan Atur toko kerja (lihat di bawah).',
            ],
          },
          {
            p: 'SPV hanya bisa membuat dan mengelola akun DA. Akun Manager dan SPV diurus Manager. Manager juga bisa Impor DA dari CSV.',
          },
        ],
      },
      {
        q: 'Bagaimana mengatur toko kerja DA?',
        body: [
          {
            p: 'Satu DA bisa bekerja di banyak toko di banyak wilayah. Toko kerja menentukan toko apa saja yang muncul saat DA memulai hari kerja; toko lain ditolak server.',
          },
          {
            steps: [
              'Di Pengguna, buka menu baris DA itu lalu pilih Atur toko kerja.',
              'Cari toko (nama toko, nama Guardian, atau kota) atau saring Wilayah.',
              'Centang setiap toko tempat DA itu bertugas. Pilih semua yang tampil mencentang semua hasil saringan; Kosongkan pilihan melepas semuanya; Hanya yang dipilih menampilkan pilihan saat ini.',
              'Periksa ringkasan (n toko dipilih di n wilayah), lalu Simpan toko kerja.',
            ],
          },
          {
            list: [
              'Kolom Toko kerja di tabel Pengguna menunjukkan jumlah toko, atau Belum diatur.',
              'Selama DA belum punya toko kerja, ia memakai semua toko di wilayah utamanya. Tanpa toko kerja dan tanpa wilayah utama, DA belum bisa membuka hari kerja.',
              'Mengubah toko kerja tidak mengubah riwayat: hari kerja lama tetap tercatat di tokonya.',
              'Wilayah utama dipakai untuk mengelompokkan DA di laporan. Bila kosong, diisi otomatis dari wilayah yang paling banyak di toko kerjanya.',
              'Setiap perubahan tercatat di log audit (toko yang ditambah dan dilepas).',
            ],
          },
        ],
      },
      {
        q: 'Bagaimana mengatur ulang kata sandi atau menonaktifkan akun?',
        body: [
          {
            list: [
              'Reset kata sandi: kata sandi sementara dibuat dan tampil sekali, semua perangkat akun itu keluar, dan sidik jari atau wajahnya dicabut. Pemiliknya wajib mengganti saat masuk.',
              'Nonaktifkan: akun tidak bisa masuk lagi; riwayatnya tetap. Aktifkan untuk memulihkan.',
              'Superadmin juga bisa Atur kata sandi (menulis kata sandi sementara sendiri) dan Ubah username (dengan alasan; semua perangkatnya keluar dan ia masuk dengan username baru).',
            ],
          },
          {
            terms: [
              { term: 'Terakhir masuk', text: 'Kapan akun terakhir masuk, atau Belum pernah.' },
              {
                term: 'Wajib ganti sandi',
                text: 'Akun masih memakai kata sandi sementara.',
              },
              { term: 'Status', text: 'Aktif atau Nonaktif.' },
            ],
          },
          {
            p: 'Unduh daftar (CSV) mengunduh daftar akun. Peran dan status akun Anda sendiri tidak bisa Anda ubah.',
          },
        ],
      },
    ],
  },
  {
    id: 'master',
    title: 'Data master',
    summary: 'Wilayah, outlet, dan produk.',
    roles: MANAGER,
    topics: [
      {
        q: 'Bagaimana mengelola wilayah, outlet, dan produk?',
        body: [
          {
            steps: [
              'Buka Data master, pilih tab Wilayah, Outlet, atau Produk.',
              'Tambah untuk satu data, Ubah dari baris, atau Impor CSV untuk banyak data (Periksa dulu, lalu Impor).',
              'Nonaktifkan data yang tidak dipakai lagi; datanya tidak dihapus dan riwayatnya tetap.',
            ],
          },
          {
            terms: [
              {
                term: 'Nama kita (Regenesis)',
                text: 'Nama yang dibaca dan diketik semua pengguna di seluruh aplikasi.',
              },
              {
                term: 'Nama Guardian',
                text: 'Nama yang dipakai Guardian, kunci pencocokan laporan Guardian. Ubah hanya bila Guardian mengganti namanya; alasan wajib dan tercatat.',
              },
              {
                term: 'Jam buka dan Jam tutup (outlet)',
                text: 'Dipakai untuk tanda Transaksi di luar jam buka. Kosongkan untuk memakai jam wajar dari Pengaturan.',
              },
              {
                term: 'Range dan Channel (produk)',
                text: 'Kelompok produk (misalnya CICA DAILY) dan saluran (RETAIL atau MEDICAL & RETAIL).',
              },
              {
                term: 'Harga daftar (RRP)',
                text: 'Dipakai menghitung nominal transaksi DA. Perubahan berlaku mulai hari ini; penjualan sebelumnya tetap memakai harga saat itu.',
              },
            ],
          },
          {
            p: 'Saring Hanya yang belum bernama Regenesis untuk menemukan data yang namanya masih sama dengan nama Guardian.',
          },
        ],
      },
    ],
  },
  {
    id: 'ekspor',
    title: 'Ekspor data',
    summary: 'Mengunduh data sebagai Excel atau CSV.',
    topics: [
      {
        q: 'Bagaimana mengekspor data?',
        body: [
          {
            steps: [
              'Buka Ekspor data dan pilih periode serta saringan bila diminta.',
              'Unduh satu berkas Excel berisi semua data yang boleh Anda unduh, atau pilih satu jenis sebagai Excel atau CSV.',
            ],
          },
          {
            p: 'Jenis data: log penjualan, pelanggan (Manager), data traffic, stok toko SPV, hari kerja, stok harian DA, scorecard, pengiriman dan pemindahan stok, stok realtime, klasifikasi toko, peringkat DA, outlet, wilayah, dan produk, nominal penjualan (Rp), capaian DA bulanan, event dan promo, serta diskon event per produk. Manager dan Superadmin juga mendapat log audit, pengguna, outlet dan wilayah, produk, KPI, dan target.',
          },
          {
            note: 'Log penjualan untuk SPV tidak memuat nama dan nomor HP pelanggan. Setiap unduhan tercatat di log audit beserta filternya.',
          },
        ],
      },
    ],
  },
  {
    id: 'pengaturan',
    title: 'Pengaturan',
    summary: 'Ambang dan batas yang dipakai di seluruh aplikasi.',
    roles: MANAGER,
    topics: [
      {
        q: 'Apa arti setiap pengaturan?',
        body: [
          {
            terms: [
              {
                term: 'Merah di bawah dan Hijau mulai dari (%)',
                text: 'Ambang warna capaian. Bawaan 70 dan 100; di antaranya kuning.',
              },
              {
                term: 'Maksimal hitungan stok per produk',
                text: 'Batas angka satu hitungan stok (bawaan 999).',
              },
              {
                term: 'Maksimal qty per produk dalam satu transaksi',
                text: 'Bawaan 50.',
              },
              {
                term: 'Batal tanpa alasan selama (menit)',
                text: 'Jeda DA bisa membatalkan transaksinya tanpa alasan (bawaan 5).',
              },
              {
                term: 'Sinkron dianggap tertunda setelah (menit)',
                text: 'Batas tanda Sinkron tertunda.',
              },
              {
                term: 'Jumlah transaksi dianggap beruntun dan Dalam jeda (detik)',
                text: 'Batas tanda Banyak transaksi dalam jeda singkat.',
              },
              {
                term: 'Jam wajar mulai dan selesai',
                text: 'Dipakai bila outlet tidak punya jam buka sendiri (bawaan 08.00 sampai 22.00).',
              },
              {
                term: 'Simpangan baku di atas rata-rata',
                text: 'Batas tanda Jauh di atas rata-rata DA lain.',
              },
              {
                term: 'Stok menipis jika sisa kurang dari atau sama dengan',
                text: 'Batas Menipis di Stok realtime dan Stok toko (bawaan 3).',
              },
              {
                term: 'Toko dianggap belum dicek setelah (hari)',
                text: 'Batas status Sudah lama di Stok toko (bawaan 14).',
              },
              {
                term: 'Selisih skor minimal untuk cocok otomatis',
                text: 'Seberapa yakin pencocokan nama produk Guardian harus unggul sebelum dicocokkan sendiri.',
              },
              {
                term: 'Keluar otomatis dan Masa masuk paling lama',
                text: 'Hanya Superadmin yang bisa mengubahnya (bawaan 20 menit dan 12 jam).',
              },
            ],
          },
          {
            p: 'Setiap perubahan tercatat di log audit. Kembalikan ke bawaan memulihkan nilai bawaan.',
          },
        ],
      },
    ],
  },
  {
    id: 'audit',
    title: 'Log audit',
    summary: 'Catatan semua perubahan, hanya bisa dibaca.',
    roles: MANAGER,
    topics: [
      {
        q: 'Apa isi log audit?',
        body: [
          {
            p: 'Setiap perubahan, pembatalan, koreksi, perubahan KPI dan target, perubahan akun dan toko kerja, impor, unduhan, dan gagal masuk. Log tidak bisa diubah atau dihapus oleh siapa pun di aplikasi.',
          },
          {
            terms: [
              { term: 'Waktu', text: 'Saat perubahan terjadi.' },
              { term: 'Pelaku', text: 'Siapa yang melakukannya, atau Sistem.' },
              { term: 'Aksi dan Objek', text: 'Apa yang dilakukan dan pada data apa.' },
              { term: 'Alasan', text: 'Alasan yang ditulis, bila ada.' },
              { term: 'Rincian', text: 'Nilai Sebelum dan Sesudah.' },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'sistem',
    title: 'Sistem (Superadmin)',
    summary: 'Kondisi aplikasi, sesi masuk, keamanan, dan basis data.',
    roles: ['SUPERADMIN'],
    topics: [
      {
        q: 'Apa isi halaman Sistem?',
        body: [
          {
            terms: [
              {
                term: 'Ringkasan',
                text: 'Versi aplikasi, menyala sejak, PostgreSQL, ukuran basis data, koneksi, migrasi terpasang, waktu respons, konfigurasi, dan status notifikasi push.',
              },
              {
                term: 'Sesi masuk',
                text: 'Semua perangkat yang sedang masuk. Keluarkan sesi yang tidak dikenal.',
              },
              {
                term: 'Keamanan masuk',
                text: 'Akun yang terkunci sementara (Buka kunci) dan percobaan masuk terbaru, termasuk nama pengguna yang tidak ada.',
              },
              {
                term: 'Basis data',
                text: 'Tabel terbesar, berkas cadangan (Unduh, tercatat di log audit), dan jumlah data uji.',
              },
            ],
          },
          {
            p: 'Pekerjaan perawatan (migrasi, cadangan, pemulihan) dilakukan lewat skrip di server, bukan dari halaman ini.',
          },
        ],
      },
    ],
  },
  {
    id: 'akun-staff',
    title: 'Akun, keamanan, dan notifikasi',
    summary: 'Kata sandi, sidik jari atau wajah, sesi, notifikasi, dan tema.',
    topics: [
      {
        q: 'Bagaimana keamanan akun Anda?',
        body: [
          {
            p: 'Anda masuk dengan nama pengguna dan kata sandi, dan bisa menambah masuk dengan sidik jari atau wajah di halaman Akun. Bila layar tidak disentuh selama 20 menit, Anda keluar otomatis; sesi juga berakhir paling lama 12 jam setelah masuk. Di halaman Akun Anda bisa melihat perangkat yang sedang masuk dan mengeluarkan yang tidak dipakai lagi.',
          },
        ],
      },
      {
        q: 'Bagaimana masuk dengan sidik jari atau wajah?',
        body: [
          {
            steps: [
              'Masuk dengan kata sandi, buka Akun.',
              'Pilih Aktifkan sidik jari atau pengenalan wajah di perangkat ini dan beri nama perangkatnya.',
              'Berikutnya, di halaman masuk pilih Masuk dengan sidik jari atau wajah.',
            ],
          },
          {
            p: 'Hanya perangkat yang memeriksa sidik jari; server hanya menyimpan kunci publik. Kata sandi tetap berlaku. Reset kata sandi mencabut semua perangkat; Superadmin juga bisa mencabutnya langsung bila ponsel hilang.',
          },
        ],
      },
      {
        q: 'Bagaimana mengaktifkan notifikasi?',
        body: [
          {
            steps: [
              'Buka Akun, bagian Notifikasi, lalu Aktifkan di perangkat ini dan izinkan di dialog browser.',
              'Pilih jenis yang Anda mau: DA belum mulai kerja (30 menit setelah jam shift dimulai), Perlu dilihat (ada tanda baru), Scorecard rendah (skor di bawah 50 persen).',
            ],
          },
          {
            p: 'Di iPhone dan iPad, tambahkan aplikasi ke Layar Utama lebih dulu. Notifikasi hanya berisi pengingat dan tautan ke halaman, tidak berisi data.',
          },
        ],
      },
      {
        q: 'Mengapa tampilan terang berubah gelap di browser saya?',
        body: [
          {
            p: 'Aplikasi sudah meminta browser untuk tidak menggelapkan halamannya. Bila masih terlihat gelap, matikan Gelapkan konten web (Chrome, Pengaturan, Tema) atau Mode malam (Samsung Internet), atau pakai tema gelap bawaan aplikasi dari tombol tema.',
          },
        ],
      },
    ],
  },
];
