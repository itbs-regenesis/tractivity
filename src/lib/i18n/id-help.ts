/**
 * The help page (D117, rewritten in Revision 9): a guide per feature for the two audiences, with steps,
 * the meaning of every column and the rules behind each number. DA screens say "kamu", the dashboard
 * says "Anda". Every answer describes what the app does today; when a screen changes, its answer
 * changes here. The staff guide is in `id-help-staff.ts`.
 */
import type { UserRole } from '@/domain/enums';
import { helpStaff } from './id-help-staff';

/** One block of an answer: a paragraph, numbered steps, a plain list, terms (columns), a note or an example. */
export type HelpBlock =
  | { p: string }
  | { steps: string[] }
  | { list: string[] }
  | { terms: { term: string; text: string }[]; title?: string }
  | { note: string }
  | { example: string };

export type HelpTopic = { q: string; body: HelpBlock[] };

export type HelpSection = {
  id: string;
  title: string;
  summary: string;
  /** Staff roles that see the section; every staff role when omitted. */
  roles?: readonly UserRole[];
  topics: HelpTopic[];
};

const ba: HelpSection[] = [
  {
    id: 'mulai',
    title: 'Mengenal Tractivity',
    summary: 'Apa gunanya aplikasi ini, cara masuk pertama kali, dan isi menu.',
    topics: [
      {
        q: 'Apa itu Tractivity?',
        body: [
          {
            p: 'Tractivity mencatat kerja harian kamu sebagai Derma Advisor (DA) Uriage di toko Guardian: stok yang kamu hitung saat mulai dan selesai, setiap penjualan, dan data traffic toko. Dari catatan itu atasan kamu melihat capaian terhadap target.',
          },
          {
            p: 'Tractivity bukan kasir dan bukan alat pesan barang. Tidak ada harga, diskon, atau uang di aplikasi ini. Yang dicatat hanya jumlah barang (pcs).',
          },
        ],
      },
      {
        q: 'Bagaimana masuk pertama kali?',
        body: [
          {
            steps: [
              'Buka alamat Tractivity di Chrome tablet kamu.',
              'Ketik nama pengguna dan kata sandi sementara dari Manager atau SPV.',
              'Kamu langsung diminta membuat kata sandi baru: minimal 10 karakter, tidak memuat nama penggunamu, dan bukan kata sandi yang umum.',
              'Setelah tersimpan, layar Hari Ini terbuka.',
            ],
          },
          {
            note: 'Kata sandi sementara hanya berlaku sampai kamu menggantinya. Jangan berikan kata sandi kamu kepada siapa pun, termasuk DA lain.',
          },
        ],
      },
      {
        q: 'Bagaimana memasang aplikasi di tablet?',
        body: [
          {
            steps: [
              'Buka Tractivity di Chrome.',
              'Buka menu titik tiga di pojok kanan atas.',
              'Pilih Instal aplikasi atau Tambahkan ke layar utama.',
              'Ikon Tractivity muncul di layar utama. Buka dari ikon itu: aplikasi tampil penuh seperti aplikasi biasa.',
            ],
          },
        ],
      },
      {
        q: 'Apa isi menu di bawah layar?',
        body: [
          {
            terms: [
              {
                term: 'Hari Ini',
                text: 'Layar utama: mulai hari kerja, lihat unit dan transaksi hari ini, isi data traffic, dan selesai hari kerja.',
              },
              {
                term: 'Jual',
                text: 'Mencatat penjualan. Bisa dipakai setelah hari kerja dimulai.',
              },
              {
                term: 'Traffic',
                text: 'Mencatat jumlah orang yang datang, yang kamu approach, dan yang masuk ke lorong derma skincare.',
              },
              { term: 'Performa', text: 'Capaian kamu terhadap target yang ditetapkan Manager.' },
              {
                term: 'Riwayat',
                text: 'Hari kerja yang sudah kamu jalani beserta penjualan dan hitungan stoknya.',
              },
              {
                term: 'Akun',
                text: 'Kata sandi, sidik jari atau wajah, notifikasi, tema, keluar, dan halaman Bantuan ini.',
              },
            ],
          },
          {
            p: 'Tanda kecil di pojok atas menunjukkan keadaan kiriman: Semua tersimpan, Menyinkronkan, Offline dengan jumlah yang menunggu, atau jumlah yang gagal dikirim.',
          },
        ],
      },
    ],
  },
  {
    id: 'buka-hari',
    title: 'Memulai hari kerja',
    summary: 'Memilih toko dan shift, lalu menghitung stok awal semua produk.',
    topics: [
      {
        q: 'Bagaimana memulai hari kerja?',
        body: [
          {
            steps: [
              'Buka Hari Ini lalu ketuk Mulai hari kerja.',
              'Pilih toko tempat kamu bertugas hari ini. Yang tampil hanya toko kerja kamu (diatur Manager atau SPV), lengkap dengan kota dan wilayahnya. Toko yang terakhir kamu pakai diberi tanda Terakhir kamu pakai.',
              'Pilih shift yang kamu jalani: Pagi (08.00 - 17.00), Middle (11.00 - 20.00), atau Siang (14.00 - 22.00).',
              'Ketuk Hitung stok awal, lalu hitung fisik setiap produk di toko itu (penjelasannya di bawah).',
              'Ketuk Mulai hari kerja. Setelah tersimpan, kamu bisa mencatat penjualan.',
            ],
          },
          {
            note: 'Satu DA hanya membuka satu toko per hari, dan satu toko hanya punya satu DA per hari. Waktu dan tanggal kerja diambil dari server (waktu Jakarta), bukan dari jam tablet.',
          },
        ],
      },
      {
        q: 'Bagaimana mengisi stok awal?',
        body: [
          {
            p: 'Hitung fisik semua produk Uriage di toko, satu per satu. Angka awal di layar diambil dari stok akhir terakhir di toko itu, jadi kamu cukup mengubah yang berbeda.',
          },
          {
            terms: [
              {
                term: 'Tombol tambah dan kurang',
                text: 'Mengubah jumlah satu produk. Kamu juga bisa mengetik angkanya langsung.',
              },
              {
                term: 'Sama seperti kemarin',
                text: 'Mengisi semua produk dengan hitungan terakhir di toko itu. Tetap periksa rak: ubah yang berbeda.',
              },
              {
                term: 'Kosong',
                text: 'Artinya sudah dihitung dan hasilnya 0. Berbeda dengan Belum diisi, yang artinya belum dihitung.',
              },
              {
                term: 'Isi sisanya 0',
                text: 'Semua produk yang belum diisi dianggap 0. Pakai hanya kalau produk itu memang tidak ada di toko.',
              },
              {
                term: 'Hitungan berjalan',
                text: 'Tulisan seperti 25 dari 31 produk sudah dihitung menunjukkan berapa yang masih harus diisi. Semua produk harus terisi sebelum hari kerja bisa dimulai.',
              },
            ],
          },
          {
            note: 'Belum ada stok akhir sebelumnya di toko itu? Semua mulai dari 0, isi sesuai hitunganmu.',
          },
        ],
      },
      {
        q: 'Toko saya tidak muncul di daftar, kenapa?',
        body: [
          {
            list: [
              'Toko kerja belum diatur: layar Hari Ini berkata Toko kerja belum diatur. Minta Manager atau SPV mengatur toko kerja kamu di halaman Pengguna.',
              'Toko itu bukan toko kerja kamu. Daftar hanya memuat toko yang ditugaskan ke kamu, di wilayah mana pun.',
              'Toko itu sudah dibuka DA lain hari ini: tampil dengan tanda Dipakai DA lain hari ini dan tidak bisa dipilih.',
              'Toko itu dinonaktifkan oleh Manager.',
            ],
          },
          { p: 'Hubungi SPV atau Manager kalau toko yang benar tetap tidak ada.' },
        ],
      },
      {
        q: 'Salah memilih toko, bagaimana?',
        body: [
          {
            p: 'Sebelum menyimpan, ketuk Ganti outlet lalu pilih toko yang benar. Setelah hari kerja dimulai, toko tidak bisa kamu ganti sendiri: hubungi Manager supaya catatannya diperbaiki.',
          },
        ],
      },
      {
        q: 'Hari ini libur, apa yang harus saya isi?',
        body: [
          {
            p: 'Tidak ada. Layar Hari Ini berkata Hari ini libur beserta alasannya. Kamu tidak diingatkan dan tidak dianggap terlambat.',
          },
          {
            p: 'Kalau kamu tetap bekerja, ketuk Tetap bekerja hari ini lalu buka hari kerja seperti biasa. Penjualanmu dihitung penuh dan hari itu tidak lagi mengurangi target.',
          },
        ],
      },
      {
        q: 'Kemarin lupa menutup hari kerja, bagaimana?',
        body: [
          {
            p: 'Layar Hari Ini menampilkan Hari kerja (tanggal) belum ditutup. Ketuk Tutup hari kerja itu, hitung stok akhirnya, lalu simpan. Setelah itu kamu bisa memulai hari ini.',
          },
          {
            p: 'Manager juga bisa menutupnya atas nama kamu. Hari yang tidak ditutup sampai akhir hari berikutnya muncul di halaman Perlu dilihat milik atasan.',
          },
        ],
      },
    ],
  },
  {
    id: 'jual',
    title: 'Mencatat penjualan',
    summary: 'Satu transaksi untuk satu pelanggan, dengan satu produk atau lebih.',
    topics: [
      {
        q: 'Bagaimana mencatat penjualan?',
        body: [
          {
            steps: [
              'Buka Jual (atau Catat penjualan di Hari Ini).',
              'Tanyakan nama dan nomor HP pelanggan, lalu ketuk Lanjut pilih produk. Kalau pelanggan tidak berkenan, ketuk Lewati, pelanggan tidak berkenan.',
              'Cari produk dengan kotak Cari produk atau saring menurut range, lalu ketuk produknya. Ketuk lagi atau pakai tombol tambah untuk menambah jumlah.',
              'Periksa isi transaksi (Lihat isi transaksi): produk dan jumlahnya.',
              'Ketuk Simpan transaksi.',
            ],
          },
          {
            list: [
              'Satu transaksi adalah satu pelanggan. Satu pelanggan boleh membeli beberapa produk.',
              'Jumlah tiap produk 1 sampai 50 dalam satu transaksi.',
              'Tanda Stok awal 0 di sebuah produk berarti stok awalnya kamu hitung 0. Penjualan tetap bisa dicatat, tetapi periksa lagi hitunganmu.',
              'Nomor HP pelanggan hanya bisa dibaca Manager.',
            ],
          },
        ],
      },
      {
        q: 'Salah mencatat penjualan, bagaimana?',
        body: [
          {
            list: [
              'Langsung setelah menyimpan: ketuk Batalkan di layar Transaksi tersimpan. Selama beberapa menit (tertulis Bisa dibatalkan ... lagi) pembatalan tidak perlu alasan.',
              'Setelah itu, masih di hari yang sama: buka Riwayat, buka hari kerja itu, pilih transaksinya, ketuk Batalkan, tulis alasan, lalu Ya, batalkan.',
              'Hari sebelumnya: hubungi Manager. Manager bisa membatalkan atau mengoreksi dengan alasan.',
            ],
          },
          {
            p: 'Transaksi yang dibatalkan tidak hilang: tetap terlihat dengan tanda Dibatalkan dan tercatat di log audit, tetapi tidak dihitung lagi. Setelah membatalkan, catat ulang transaksi yang benar.',
          },
        ],
      },
      {
        q: 'Hari kerja sudah ditutup, tetapi ada penjualan yang terlewat',
        body: [
          {
            p: 'Penjualan tidak bisa ditambah setelah hari kerja ditutup. Hubungi Manager: Manager bisa menambah transaksi untuk hari kerja yang sudah ditutup, dan itu tercatat.',
          },
        ],
      },
    ],
  },
  {
    id: 'traffic',
    title: 'Data traffic',
    summary: 'Berapa orang datang, kamu approach, dan masuk ke lorong derma skincare.',
    topics: [
      {
        q: 'Bagaimana mengisi data traffic?',
        body: [
          {
            steps: [
              'Mulai hari kerja dulu. Data traffic dicatat untuk hari kerja yang sedang berjalan.',
              'Buka Traffic (atau kartu Data traffic di Hari Ini).',
              'Isi angkanya (penjelasan tiap isian di bawah).',
              'Ketuk Simpan data traffic. Kamu boleh memperbaruinya kapan saja sepanjang hari: angkanya total berjalan.',
            ],
          },
          {
            note: 'Setiap kali kamu menyimpan, satu versi baru dibuat dan versi terbaru yang dipakai. Versi lama tetap tersimpan untuk atasan.',
          },
        ],
      },
      {
        q: 'Apa arti tiap isian data traffic?',
        body: [
          {
            terms: [
              {
                term: 'Orang yang datang ke toko',
                text: 'Semua pengunjung toko hari ini, bukan hanya yang ke counter Uriage.',
              },
              {
                term: 'Orang yang kamu approach',
                text: 'Orang yang kamu sapa dan ajak bicara. Tidak boleh lebih dari orang yang datang.',
              },
              {
                term: 'Berapa orang yang masuk ke lorong derma skincare',
                text: 'Orang yang berjalan masuk ke lorong tempat produk derma skincare berada, bukan hanya yang berhenti di counter Uriage.',
              },
              {
                term: 'Transaksi Uriage menurut kasir toko',
                text: 'Jumlah transaksi Uriage menurut catatan kasir Guardian. Boleh dikosongkan kalau belum tahu. Atasan membandingkannya dengan catatan penjualanmu.',
              },
              { term: 'Catatan', text: 'Hal penting hari ini, misalnya diskon besar di toko.' },
              {
                term: 'Sudah berapa lama stok kosong (jika ada)',
                text: 'Tulis produk yang kosong dan sejak kapan, misalnya Cica Daily kosong sejak 3 hari lalu.',
              },
              {
                term: 'Aktivitas kompetitor yang kamu lihat',
                text: 'Ketuk pilihan yang terjadi hari ini (misalnya promo atau GWP merek lain). Boleh dikosongkan, dan boleh ditambah penjelasan di kotak teks di bawahnya.',
              },
            ],
          },
          {
            p: 'Bagian Hari ini menunjukkan urutan Datang, Di-approach, Masuk lorong derma skincare, dan Beli Uriage. Angka Beli Uriage dihitung dari penjualan yang kamu catat, bukan diketik.',
          },
        ],
      },
    ],
  },
  {
    id: 'tutup-hari',
    title: 'Menutup hari kerja',
    summary: 'Menghitung stok akhir dan mengakhiri hari.',
    topics: [
      {
        q: 'Bagaimana menutup hari kerja?',
        body: [
          {
            steps: [
              'Buka Hari Ini lalu ketuk Selesai hari kerja.',
              'Hitung stok yang tersisa di toko. Hitungan dimulai dari kosong supaya jujur: isi setiap produk, produk yang tidak ada isi 0 (boleh pakai Isi sisanya 0).',
              'Ketuk Selesai hari kerja, lalu Ya, tutup hari kerja.',
            ],
          },
          {
            note: 'Setelah ditutup, penjualan tidak bisa ditambah lagi. Koreksi hanya lewat Manager.',
          },
        ],
      },
      {
        q: 'Mengapa stok akhir penting?',
        body: [
          {
            p: 'Stok akhir hari ini menjadi angka awal stok besok, dan dipakai atasan untuk melihat stok toko (Stok realtime) dan memeriksa kewajaran: misalnya penjualan yang lebih besar dari selisih stok awal dan akhir. Pemeriksaan itu hanya tanda untuk dilihat, bukan hukuman.',
          },
        ],
      },
    ],
  },
  {
    id: 'performa',
    title: 'Performa dan riwayat',
    summary: 'Capaian kamu terhadap target, dan catatan hari kerja yang sudah lewat.',
    topics: [
      {
        q: 'Bagaimana membaca layar Performa?',
        body: [
          {
            terms: [
              {
                term: 'Hari ini, Minggu ini, Bulan ini, Periode khusus',
                text: 'Periode yang dinilai. Minggu dimulai hari Senin.',
              },
              {
                term: 'Skor gabungan',
                text: 'Rata-rata capaian semua target kamu, dibobot sesuai pentingnya. Capaian di atas batas yang ditetapkan Manager dihitung sampai batas itu saja.',
              },
              {
                term: 'Target dan Capaian',
                text: 'Untuk setiap KPI: angka yang harus dicapai dan angka yang sudah kamu capai.',
              },
              {
                term: 'Status',
                text: 'Perlu dikejar (merah), Hampir (kuning), atau Tercapai (hijau), mengikuti ambang yang diatur Manager.',
              },
              {
                term: 'Hari libur diperhitungkan',
                text: 'Untuk target yang proporsional, target dikurangi sebanding dengan hari libur kamu di periode itu.',
              },
            ],
          },
          {
            p: 'Belum ada target untuk periode ini? Artinya atasan belum menetapkannya. Penjualanmu tetap tercatat.',
          },
        ],
      },
      {
        q: 'Bagaimana target nominal Rp dihitung?',
        body: [
          {
            p: 'Nominal transaksi dihitung otomatis: jumlah pcs setiap produk dikali harga daftar produk pada hari penjualan, lalu dijumlahkan. Penjualan lama yang diimpor dari berkas bisa memakai harga di berkas itu. Kamu tidak perlu mengetik rupiah. Diskon atau promo di toko tidak mengurangi angka ini, dan penjualan yang dibatalkan tidak dihitung.',
          },
          {
            example:
              'Target Rp 20.000.000 sebulan. Kamu menjual 2 Cica Daily Serum (Rp 710.000) dan 3 Thermal Water 50 ml (Rp 120.000): 1.420.000 + 360.000 = Rp 1.780.000, atau 8,9 persen dari target.',
          },
        ],
      },
      {
        q: 'Apa isi Riwayat dan analisis penjualan di layar Performa?',
        body: [
          {
            p: 'Di bawah target kamu ada analisis penjualanmu sendiri. Pilih periode: Bulan ini, Bulan lalu, 3 bulan terakhir, Minggu ini, Minggu lalu, atau Rentang bebas. Tampil grafik penjualan per minggu, produk terlarismu, toko dengan penjualan terbanyak, penjualan per hari, event, dan riwayat transaksi. DA lain tidak bisa melihat angkamu.',
          },
          {
            terms: [
              {
                term: 'Nominal, Unit, Transaksi, Hari kerja, Rata-rata per transaksi',
                text: 'Ringkasan periode itu.',
              },
              {
                term: 'Penjualan per hari',
                text: 'Satu batang per hari yang ada penjualan. Hari yang ada event di toko diberi tanda dan nama event.',
              },
              {
                term: 'Produk terlaris dan Toko dengan penjualan terbanyak',
                text: 'Urutan produk menurut pcs, dan toko menurut nominal beserta jumlah hari kamu bertugas di sana.',
              },
              {
                term: 'Riwayat transaksi',
                text: 'Setiap transaksi: waktu, produk, toko, dan nominal. Yang dibatalkan tertulis Dibatalkan.',
              },
              {
                term: 'Unduh Excel',
                text: 'Menyimpan data periode yang dipilih sebagai berkas Excel.',
              },
            ],
          },
        ],
      },
      {
        q: 'Apa isi Riwayat?',
        body: [
          {
            p: 'Daftar hari kerja kamu, terbaru di atas, dengan status Berjalan atau Selesai, jumlah pcs dan transaksi. Ketuk satu hari untuk melihat rinciannya: setiap penjualan, stok awal, dan stok akhir. Penjualan hari yang sama bisa dibatalkan dari sini dengan alasan.',
          },
        ],
      },
    ],
  },
  {
    id: 'kalender',
    title: 'Kalender event',
    summary: 'Mencatat event dan promo di toko kerjamu.',
    topics: [
      {
        q: 'Bagaimana menambah event?',
        body: [
          {
            p: 'Buka kalender dari ikon kalender di bagian atas layar. Kalender hanya untuk catatan analisis: tidak mengubah harga, target, atau penjualanmu.',
          },
          {
            steps: [
              'Ketuk tanggal event, atau tombol Tambah event. Bila tanggal itu sudah ada event, tampil daftarnya dulu: ketuk Tambah event di bawahnya.',
              'Isi nama event dan tanggal mulai serta selesai, lalu centang satu atau beberapa toko kerjamu (bila toko kerjamu hanya satu, sudah tercentang).',
              'Pilih jenis promosi: Diskon, Bundling, Referral, Workshop, Gift with Purchase, atau Lainnya (tulis namanya).',
              'Untuk Diskon, isi persen setiap produk. Pakai Isi massal lalu Terapkan ke semua, kemudian ubah yang berbeda. Tulis 0 untuk produk tanpa diskon.',
              'Tambahkan catatan bila perlu, lalu ketuk Simpan event.',
            ],
          },
          {
            p: 'Nama event tampil di kotak tanggalnya. Untuk melihat rincian, ketuk tanggalnya lalu nama event. Ikon pensil mengubah dan ikon tempat sampah menghapus, hanya untuk event yang kamu buat sendiri; event buatan SPV atau Manager hanya bisa kamu lihat. Kalender perlu sinyal.',
          },
        ],
      },
    ],
  },
  {
    id: 'offline',
    title: 'Bekerja tanpa sinyal',
    summary: 'Apa yang tetap bisa dipakai, dan kapan data terkirim.',
    topics: [
      {
        q: 'Tidak ada sinyal, apa yang terjadi?',
        body: [
          {
            p: 'Tetap catat seperti biasa. Catatanmu disimpan di tablet dan terkirim sendiri, berurutan, begitu sinyal kembali, dengan waktu saat kamu mencatatnya.',
          },
          {
            terms: [
              { term: 'Semua tersimpan', text: 'Semua catatan sudah sampai di server.' },
              { term: 'Menyinkronkan', text: 'Catatan sedang dikirim.' },
              {
                term: 'Offline, n menunggu terkirim',
                text: 'Ada n catatan di tablet yang akan dikirim saat sinyal kembali.',
              },
              {
                term: 'n gagal dikirim',
                text: 'Server menolak n catatan. Ketuk tandanya untuk melihat alasannya, lalu Kirim ulang atau Buang.',
              },
            ],
          },
          {
            note: 'Jangan menghapus data browser dan jangan keluar dari akun sebelum semuanya terkirim.',
          },
        ],
      },
      {
        q: 'Apa saja yang bisa dipakai tanpa sinyal?',
        body: [
          {
            p: 'Setelah kamu masuk sekali saat ada sinyal, layar Hari Ini, Mulai hari kerja, Jual, Traffic, Selesai hari kerja, dan Riwayat bisa dibuka tanpa sinyal. Yang perlu sinyal: masuk dengan akun, layar Performa dan Akun, Bantuan, dan angka terbaru dari server. Buka aplikasi sekali di tempat yang ada sinyal sebelum berangkat ke toko.',
          },
          {
            p: 'Kalau tablet dipakai bergantian, catatan milik akun lain yang belum terkirim tidak dikirim atas namamu dan tidak hilang: catatan itu menunggu pemiliknya masuk lagi.',
          },
        ],
      },
    ],
  },
  {
    id: 'akun',
    title: 'Akun, keamanan, dan notifikasi',
    summary: 'Kata sandi, sidik jari atau wajah, keluar otomatis, dan pengingat.',
    topics: [
      {
        q: 'Lupa kata sandi?',
        body: [
          {
            p: 'Minta SPV atau Manager mengatur ulang. Kamu mendapat kata sandi sementara dan diminta membuat yang baru saat masuk. Semua perangkatmu keluar saat kata sandi diatur ulang.',
          },
        ],
      },
      {
        q: 'Mengapa aku keluar sendiri dari aplikasi?',
        body: [
          {
            p: 'Demi keamanan, kamu keluar otomatis setelah 20 menit layar tidak disentuh, dan paling lama 12 jam setelah masuk. Dua menit sebelumnya muncul peringatan dengan tombol Tetap masuk. Catatan yang belum terkirim tetap aman di tablet dan terkirim setelah kamu masuk lagi dengan akun yang sama.',
          },
        ],
      },
      {
        q: 'Bagaimana masuk dengan sidik jari atau wajah?',
        body: [
          {
            steps: [
              'Masuk dulu dengan kata sandi.',
              'Buka Akun, lalu pilih Aktifkan sidik jari atau pengenalan wajah di perangkat ini.',
              'Ikuti permintaan tablet (sentuh sensor atau lihat kamera).',
              'Berikutnya, di halaman masuk ketuk Masuk dengan sidik jari atau wajah.',
            ],
          },
          {
            p: 'Sidik jarimu tidak dikirim ke server. Kata sandi tetap bisa dipakai. Ganti tablet? Daftarkan lagi di tablet yang baru. Tablet hilang? Minta Superadmin mencabutnya.',
          },
        ],
      },
      {
        q: 'Bagaimana mengaktifkan notifikasi?',
        body: [
          {
            steps: [
              'Buka Akun, bagian Notifikasi.',
              'Ketuk Aktifkan di perangkat ini, lalu izinkan di dialog browser.',
              'Pilih pengingat yang kamu mau: Pengingat mulai kerja (10 menit sebelum jam shift, bila kamu belum membuka hari) dan Pengingat tutup hari (saat shift selesai dan hari kerja masih terbuka).',
            ],
          },
          { p: 'Notifikasi hanya berisi pengingat, tidak berisi data penjualan.' },
        ],
      },
    ],
  },
];

export const idHelp = {
  title: 'Bantuan',
  hintBa: 'Panduan lengkap memakai Tractivity, dari mulai hari kerja sampai menutupnya.',
  hintStaff:
    'Panduan lengkap setiap halaman dasbor: cara memakai, cara mengisi dan mengubah, arti setiap kolom, dan dari mana angkanya berasal.',
  open: 'Bantuan dan pertanyaan umum',
  openHint: 'Cara memakai Tractivity, langkah demi langkah.',
  contact: 'Belum terjawab? Hubungi Manager atau SPV kamu.',
  contactStaff: 'Belum terjawab? Hubungi pemilik aplikasi.',
  search: 'Cari di bantuan',
  searchHint: 'Ketik kata, misalnya stok, scorecard, atau target',
  contents: 'Daftar isi',
  results: '{n} topik cocok',
  noResults: 'Tidak ada topik yang cocok. Coba kata lain.',
  stepsLabel: 'Langkah',
  exampleLabel: 'Contoh',
  noteLabel: 'Perlu diingat',
  ba,
  staff: helpStaff,
};
