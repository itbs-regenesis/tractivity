/**
 * The help page (D117): short questions and answers for the two audiences. BA screens say "kamu",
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
      a: 'Buka Hari Ini, pilih outlet tempat kamu bertugas, lalu hitung stok awal semua produk dan simpan. Setelah itu kamu bisa mencatat penjualan. Satu BA hanya membuka satu outlet per hari, dan satu outlet hanya punya satu BA per hari.',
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
      a: 'Tetap catat seperti biasa. Penjualanmu disimpan di tablet dan terkirim sendiri begitu sinyal kembali. Tanda di pojok atas menunjukkan berapa yang masih menunggu. Jangan keluar dari akun atau menghapus data browser sebelum semuanya terkirim.',
    },
    {
      q: 'Apa itu Data traffic?',
      a: 'Di layar Traffic kamu mengisi jumlah orang yang datang ke toko, yang kamu sapa (approach), dan yang melihat-lihat di counter Uriage. Angkanya total berjalan, jadi boleh kamu perbarui sepanjang hari.',
    },
    {
      q: 'Bagaimana menutup hari kerja?',
      a: 'Buka Hari Ini lalu pilih Tutup hari kerja. Hitung stok akhir semua produk dan simpan. Setelah ditutup, hari itu selesai dan penjualan baru tidak bisa dicatat lagi.',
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
      a: 'Skor tiap BA adalah rata-rata tertimbang capaian setiap KPI, dengan bobot dan batas capaian yang ditetapkan di KPI. Warna mengikuti ambang di Pengaturan: merah di bawah batas merah, hijau mulai batas hijau, kuning di antaranya.',
    },
    {
      q: 'Bagaimana membuat KPI dan target?',
      a: 'Hanya Manager. Buka KPI dan target, pilih KPI baru, tentukan metrik dan periodenya, lalu tambahkan target untuk semua BA atau untuk BA atau outlet tertentu. Perubahan berlaku mulai tanggal yang dipilih dan tidak mengubah periode yang sudah lewat.',
    },
    {
      q: 'Apa arti "Sementara" pada bulan di Ringkasan?',
      a: 'Angka bulan itu belum dicocokkan dengan laporan Guardian. Setelah laporan diimpor dan hasilnya dikonfirmasi di halaman Verifikasi, bulan itu berstatus Final.',
    },
    {
      q: 'Apakah Verifikasi Guardian membuktikan penjualan?',
      a: 'Tidak. Verifikasi membatasi klaim BA sampai sebesar yang tertulis di laporan Guardian untuk tiap outlet dan produk (yang dipakai adalah yang lebih kecil). Ini batas atas, bukan bukti bahwa penjualan benar terjadi.',
    },
    {
      q: 'Bagaimana mengekspor data?',
      a: 'Hanya Manager. Buka Ekspor data: satu berkas Excel berisi semua data, atau tiap jenis sebagai Excel atau CSV. Setiap unduhan tercatat di log audit. Dari Ringkasan, tombol Ekspor mengunduh peringkat dan log penjualan untuk periode yang sedang dilihat.',
    },
    {
      q: 'Bagaimana mengelola akun BA?',
      a: 'Buka Pengguna. Anda bisa membuat akun, mengatur ulang kata sandi (sementara dan wajib diganti), dan menonaktifkan akun. SPV hanya mengelola akun BA; akun Manager dan SPV hanya diurus Manager.',
    },
    {
      q: 'Bagaimana menandai hari tidak bekerja?',
      a: 'Manager membuka Hari libur, memilih BA dan tanggal, lalu menandai. Target yang proporsional memperhitungkan hari itu. SPV hanya dapat melihatnya.',
    },
    {
      q: 'Bagaimana keamanan akun Manager dan SPV?',
      a: 'Manager dan SPV wajib memakai aplikasi autentikator (2FA) saat masuk. Di halaman Akun Anda bisa melihat perangkat yang sedang masuk dan mengeluarkan yang tidak lagi dipakai. Semua perubahan tercatat di log audit.',
    },
    {
      q: 'Adakah pintasan keyboard?',
      a: 'Tekan Ctrl K di laptop untuk mencari halaman atau mengganti tema. Ketik sebagian nama halaman, pilih dengan panah, lalu tekan Enter.',
    },
  ] satisfies HelpItem[],
} as const;
