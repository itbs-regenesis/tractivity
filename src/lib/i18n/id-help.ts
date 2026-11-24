/**
 * The help page (D117): short questions and answers for the two audiences. DA screens say "kamu",
 * the dashboard says "Anda". Every answer describes what the app does today; when a screen changes,
 * its answer changes here.
 */
export type HelpItem = { q: string; a: string };

export const idHelp = {
  title: 'Bantuan',
  hintBa: 'Jawaban singkat untuk hal yang sering ditanyakan saat bekerja.',
  hintStaff: 'Jawaban singkat tentang membaca dashboard dan mengelola data.',
  open: 'Bantuan dan pertanyaan umum',
  openHint: 'Cara memakai Tractivity, langkah demi langkah.',
  contact: 'Belum terjawab? Hubungi Manager atau SPV kamu.',
  contactStaff: 'Belum terjawab? Hubungi pemilik aplikasi.',

  ba: [
    {
      q: 'Bagaimana memulai hari kerja?',
      a: 'Buka Hari Ini, pilih outlet tempat kamu bertugas, pilih shift (Pagi 08.00 - 17.00, Middle 11.00 - 20.00, atau Siang 14.00 - 22.00), lalu hitung stok awal semua produk dan simpan. Setelah itu kamu bisa mencatat penjualan. Satu DA hanya membuka satu outlet per hari, dan satu outlet hanya punya satu DA per hari.',
    },
    {
      q: 'Bagaimana mencatat penjualan?',
      a: 'Buka Jual. Isi nama pelanggan (boleh dilewati bila pelanggan tidak berkenan), pilih produk dan jumlahnya, lalu simpan. Satu pelanggan boleh membeli beberapa produk dalam satu transaksi, tiap produk 1 sampai 50.',
    },
    {
      q: 'Salah mencatat penjualan, bagaimana?',
      a: 'Penjualan milikmu di hari yang sama bisa dibatalkan dari layar Riwayat. Penjualan yang dibatalkan tetap terlihat dengan tandanya dan tercatat di log audit, tidak hilang. Untuk koreksi hari sebelumnya, hubungi Manager.',
    },
    {
      q: 'Tidak ada sinyal, apa yang terjadi?',
      a: 'Tetap catat seperti biasa. Penjualanmu disimpan di tablet dan terkirim sendiri begitu sinyal kembali, dengan waktu saat kamu mencatatnya. Tanda di pojok atas menunjukkan berapa yang masih menunggu. Jangan menghapus data browser sebelum semuanya terkirim. Kalau ada catatan yang ditolak server, catatan itu tidak hilang: buka tanda di pojok atas untuk melihat alasannya, lalu kirim ulang atau buang.',
    },
    {
      q: 'Apa saja yang bisa dipakai tanpa sinyal?',
      a: 'Setelah kamu masuk sekali saat ada sinyal, layar Hari Ini, Mulai hari kerja (hitung stok awal), Jual, Traffic, Selesai hari kerja (stok akhir) dan Riwayat bisa dibuka tanpa sinyal. Yang kamu catat disimpan di tablet dan terkirim otomatis, berurutan, saat sinyal kembali. Yang perlu sinyal: masuk dengan akun, layar Performa dan Akun, Bantuan, dan melihat angka terbaru dari server. Buka aplikasi sekali di tempat yang ada sinyal sebelum berangkat ke toko.',
    },
    {
      q: 'Hari ini libur, apa yang harus saya isi?',
      a: 'Tidak ada. Hari libur: tidak ada yang perlu diisi. Layar Hari Ini berkata "Hari ini libur", kamu tidak diingatkan dan tidak dianggap terlambat. Kalau kamu tetap bekerja, buka hari kerja seperti biasa lewat Tetap bekerja hari ini: penjualanmu dihitung dan hari itu tidak mengurangi targetmu.',
    },
    {
      q: 'Apa itu Data traffic?',
      a: 'Di layar Traffic kamu mengisi jumlah orang yang datang ke toko, yang kamu sapa (approach), dan berapa orang yang masuk ke lorong derma skincare. Angkanya total berjalan, jadi boleh kamu perbarui sepanjang hari. Ada juga dua isian bebas: sudah berapa lama stok kosong (kalau ada), dan aktivitas kompetitor seperti promo atau GWP. Tulis singkat dengan kata-katamu sendiri.',
    },
    {
      q: 'Bagaimana menutup hari kerja?',
      a: 'Buka Hari Ini lalu pilih Tutup hari kerja. Hitung stok akhir semua produk dan simpan. Setelah ditutup, hari itu selesai dan penjualan baru tidak bisa dicatat lagi.',
    },
    {
      q: 'Mengapa aku keluar sendiri dari aplikasi?',
      a: 'Demi keamanan, kamu keluar otomatis setelah 20 menit layar tidak disentuh, dan paling lama 12 jam setelah masuk. Dua menit sebelumnya muncul peringatan dengan tombol Tetap masuk. Catatan yang belum terkirim tetap aman di tablet dan terkirim setelah kamu masuk lagi dengan akun yang sama. Menutup browser tanpa keluar juga mengakhiri sesi.',
    },
    {
      q: 'Bagaimana masuk dengan sidik jari atau wajah?',
      a: 'Masuk dulu dengan kata sandi, buka Akun, lalu pilih Aktifkan sidik jari atau pengenalan wajah di perangkat ini. Setelah itu di halaman masuk ada tombol Masuk dengan sidik jari atau wajah. Sidik jarimu tidak dikirim ke server. Kata sandi tetap bisa dipakai. Kalau kamu ganti ponsel atau tablet, daftarkan lagi di perangkat yang baru; bila perangkat hilang, minta Superadmin mencabutnya.',
    },
    {
      q: 'Lupa kata sandi?',
      a: 'Minta SPV atau Manager mengatur ulang. Kamu mendapat kata sandi sementara dan diminta membuat yang baru saat masuk.',
    },
    {
      q: 'Bagaimana memasang aplikasi di tablet?',
      a: 'Buka Tractivity di Chrome, buka menu titik tiga di pojok atas, lalu pilih Instal aplikasi atau Tambahkan ke layar utama. Setelah itu aplikasi terbuka seperti aplikasi biasa.',
    },
  ] satisfies HelpItem[],

  staff: [
    {
      q: 'Bagaimana membaca halaman Capaian?',
      a: 'Skor tiap DA adalah rata-rata tertimbang capaian setiap KPI, dengan bobot dan batas capaian yang ditetapkan di KPI. Warna mengikuti ambang di Pengaturan: merah di bawah batas merah, hijau mulai batas hijau, kuning di antaranya.',
    },
    {
      q: 'Bagaimana membuat KPI dan target?',
      a: 'Hanya Manager. Buka KPI dan target, pilih KPI baru, tentukan metrik dan periodenya, lalu tambahkan target untuk semua DA atau untuk DA atau outlet tertentu. Perubahan berlaku mulai tanggal yang dipilih dan tidak mengubah periode yang sudah lewat.',
    },
    {
      q: 'Apa arti "Sementara" pada bulan di Ringkasan?',
      a: 'Angka bulan itu belum dicocokkan dengan laporan Guardian. Setelah laporan diimpor dan hasilnya dikonfirmasi di halaman Verifikasi, bulan itu berstatus Final.',
    },
    {
      q: 'Apakah Verifikasi Guardian membuktikan penjualan?',
      a: 'Tidak. Verifikasi membatasi klaim DA sampai sebesar yang tertulis di laporan Guardian untuk tiap outlet dan produk (yang dipakai adalah yang lebih kecil). Ini batas atas, bukan bukti bahwa penjualan benar terjadi.',
    },
    {
      q: 'Bagaimana mengekspor data?',
      a: 'Manager, Superadmin, dan SPV. Buka Ekspor data: satu berkas Excel berisi semua data yang boleh Anda unduh, atau tiap jenis sebagai Excel atau CSV. Manager dan Superadmin juga mendapat data pelanggan, akun, data master, KPI, target, dan log audit; SPV mendapat data operasional, dan log penjualan SPV tanpa nama dan nomor HP pelanggan. Setiap unduhan tercatat di log audit beserta filternya. Dari Ringkasan, tombol Ekspor mengunduh peringkat dan log penjualan untuk periode yang sedang dilihat.',
    },
    {
      q: 'Bagaimana mengelola akun DA?',
      a: 'Buka Pengguna. Anda bisa membuat akun, mengatur ulang kata sandi (sementara dan wajib diganti), dan menonaktifkan akun. SPV hanya mengelola akun DA; akun Manager dan SPV hanya diurus Manager.',
    },
    {
      q: 'Bagaimana menandai hari tidak bekerja?',
      a: 'Manager atau Superadmin membuka Hari libur, memilih DA (atau Libur untuk semua DA bagi libur nasional) dan tanggal, mengisi alasan, lalu menandai. Untuk tanggal yang sudah lewat, alasan wajib jelas (minimal 5 huruf) dan perubahan dicatat sebagai mundur di log audit. SPV hanya dapat melihatnya.',
    },
    {
      q: 'Cara kerja skema hari libur',
      a: 'Hari libur berarti tidak ada kewajiban dan tidak ada peringatan: DA yang libur tidak diingatkan, tidak dilaporkan sebagai belum mulai, tidak menimbulkan temuan, dan tampil sebagai Libur di Aktivitas; layar DA berkata Hari ini libur. Target yang proporsional dikurangi sebanyak hari libur. Kalau DA tetap bekerja pada hari libur, kerjanya dihitung penuh dan hari itu tidak lagi mengurangi target. Hari libur bisa dibuat untuk satu atau banyak DA, satu rentang tanggal, atau semua DA sekaligus. Penjelasan lengkap dengan tabelnya ada di panduan pengguna, bagian Cara kerja skema hari libur.',
    },
    {
      q: 'Bagaimana keamanan akun Anda?',
      a: 'Anda masuk dengan nama pengguna dan kata sandi. Anda bisa menambah masuk dengan sidik jari atau wajah di halaman Akun. Bila layar tidak disentuh selama 20 menit, Anda keluar otomatis dan harus masuk lagi; sesi juga berakhir paling lama 12 jam setelah masuk. Di halaman Akun Anda bisa melihat perangkat yang sedang masuk dan mengeluarkan yang tidak lagi dipakai. Semua perubahan tercatat di log audit.',
    },
    {
      q: 'Bagaimana membaca Stok realtime?',
      a: 'Stok realtime menampilkan perkiraan stok tiap toko: hitungan terakhir (stok awal atau akhir DA, atau hitungan SPV) dikurangi penjualan sesudahnya. Pengiriman barang dan pemindahan stok tidak tercatat di sana, jadi hitung ulang di toko untuk memastikan. Produk yang belum pernah dihitung di sebuah toko tidak tampil sebagai Habis: stoknya belum diketahui, dan jumlah produk yang sudah dihitung tertulis (misalnya 14/31). Di tampilan Per produk, saran pemindahan menunjukkan toko yang berlebih dan lambat sebagai sumber untuk toko yang habis.',
    },
    {
      q: 'Bagaimana mengisi scorecard toko?',
      a: 'SPV dan Manager membuka Scorecard, memilih Isi scorecard, memilih toko, menjawab pertanyaan Ya atau Tidak, mengambil foto planogram dan promosi (maksimal 10 MB per foto), mengisi traffic dan penjualan kompetitor menurut store manager, lalu menyimpan. Catatan tidak bisa diubah setelah disimpan; Manager mengatur pertanyaannya di Atur pertanyaan, dan catatan lama tetap memuat pertanyaan seperti saat diisi.',
    },
    {
      q: 'Bagaimana klasifikasi toko bekerja?',
      a: 'Manager menyusun variabel pengukuran (diketik atau diukur sistem), kelas, dan aturan di halaman Klasifikasi toko. Toko masuk kelas tertinggi yang salah satu aturannya cocok; toko yang nilainya belum ada tidak dimasukkan ke kelas atas dengan tebakan. Tombol Mengapa memberi satu kalimat jawaban, lalu tiap aturan, syarat, dan nilai yang dilihat, dan penjelasan cara kerjanya. Aturan boleh memakai nama toko, nama Guardian, kota, dan wilayah. Sebelum menyimpan aturan, Periksa dampak menunjukkan toko mana yang akan berubah kelas. SPV, Manager, dan Superadmin bisa memilih kelas sebuah toko dengan tangan di halaman Klasifikasi manual: pilihan itu mengalahkan aturan sampai dikembalikan ke Ikuti aturan, dan hasil aturan tetap terlihat. Nilai yang diketik Manager ada di tab Nilai manual (tabel toko dan variabel, bisa tempel dari spreadsheet).',
    },
    {
      q: 'Apa isi halaman Aktivitas?',
      a: 'Catatan terbaru DA dan SPV dalam 14 hari terakhir: hari kerja dibuka atau ditutup, penjualan, Data traffic, kunjungan stok, dan scorecard. Halaman memperbarui diri tiap beberapa detik; saring menurut jenis atau wilayah.',
    },
    {
      q: 'Apa isi halaman Wawasan?',
      a: 'Untuk SPV, Manager, dan Superadmin. Grafik skor scorecard per bulan (bisa dibandingkan dengan satu wilayah), pertanyaan yang paling sering gagal, toko dari skor terendah beserta naik atau turunnya, aktivitas kompetitor menurut merek, jenis, dan bulan, corong traffic, dan jumlah toko yang perlu dikunjungi. Semuanya dihitung dari data yang sudah dicatat; halaman ini tidak mengubah apa pun.',
    },
    {
      q: 'Bagaimana mengaktifkan notifikasi?',
      a: 'Buka Akun, bagian Notifikasi, lalu ketuk Aktifkan di perangkat ini dan izinkan di dialog peramban. Setelah itu pengingat dan kabar penting tiba walau aplikasi ditutup. DA mendapat pengingat mulai kerja 10 menit sebelum shift dan pengingat tutup hari; SPV dan Manager mendapat kabar DA belum mulai, temuan baru, dan scorecard rendah. Tiap jenis bisa dimatikan sendiri-sendiri. Di iPhone dan iPad, tambahkan aplikasi ke Layar Utama lebih dulu.',
    },
    {
      q: 'Mengapa tampilan terang berubah gelap di peramban saya?',
      a: 'Aplikasi sudah meminta peramban untuk tidak menggelapkan halamannya sendiri. Bila masih terlihat gelap, matikan Gelapkan konten web (Chrome, Pengaturan, Tema) atau Mode malam (Samsung Internet), atau pakai tema gelap bawaan aplikasi dari tombol tema. Beri tahu administrator nama dan versi peramban Anda.',
    },
    {
      q: 'Apa yang bisa dilakukan Superadmin?',
      a: 'Semua yang dapat dilakukan Manager, ditambah halaman Sistem (kondisi aplikasi dan basis data, sesi masuk, akun terkunci, percobaan masuk) dan mengatur kata sandi akun mana pun dari halaman Pengguna. Akun Superadmin tidak terlihat oleh Manager.',
    },
    {
      q: 'Bagaimana mengubah username seseorang?',
      a: 'Hanya Superadmin. Di halaman Pengguna, buka menu baris orangnya, pilih Ubah username, tulis username baru (huruf kecil, angka, titik, atau alamat email) dan alasannya, lalu konfirmasi. Akunnya tetap sama dengan riwayat yang sama dan sidik jari atau wajah yang sudah didaftarkan tetap berlaku, tetapi semua perangkatnya keluar dan ia masuk lagi dengan username baru. Perubahan tercatat di log audit.',
    },
    {
      q: 'Bagaimana masuk dengan sidik jari atau wajah?',
      a: 'Masuk dulu dengan kata sandi, buka Akun, lalu pilih Aktifkan sidik jari atau pengenalan wajah di perangkat ini dan beri nama perangkatnya. Setelah itu halaman masuk punya tombol Masuk dengan sidik jari atau wajah. Hanya perangkat yang memeriksa sidik jarinya, server hanya menyimpan kunci publik. Kata sandi tetap berlaku. Reset kata sandi oleh Manager atau Superadmin mencabut semua perangkat pengguna itu; Superadmin juga bisa mencabutnya langsung bila ponsel hilang.',
    },
    {
      q: 'Adakah pintasan keyboard?',
      a: 'Tekan Ctrl K di laptop untuk mencari halaman atau mengganti tema. Ketik sebagian nama halaman, pilih dengan panah, lalu tekan Enter.',
    },
  ] satisfies HelpItem[],
} as const;
