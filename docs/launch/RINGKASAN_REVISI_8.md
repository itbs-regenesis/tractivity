# Ringkasan Revisi 8: apa yang berubah untuk Anda

Ditulis dengan bahasa sehari-hari. Laporan teknis lengkapnya ada di `docs/REPORT_REVISI_8.md`.

## Untuk DA

- Di aplikasi sekarang tertulis **DA (Derma Advisor)**.
- **Tanpa sinyal tetap bisa bekerja.** Selama kamu pernah membuka aplikasi dengan sinyal di tablet itu, halaman Hari Ini, Mulai hari kerja, Jual, Traffic, Selesai hari kerja, dan Riwayat tetap terbuka. Penjualan tersimpan di tablet dan terkirim sendiri saat sinyal kembali.
- **Tidak ada lagi kode 6 angka.** Masuk dengan username dan kata sandi. Boleh menambah sidik jari atau wajah di menu Akun supaya masuk lebih cepat.
- Kalau layar tidak disentuh 20 menit, aplikasi memberi peringatan dua menit sebelumnya, lalu keluar sendiri. Catatan yang belum terkirim tidak hilang.
- Pertanyaan traffic sekarang: **"Berapa orang yang masuk ke lorong derma skincare"**.
- Pada hari libur layarmu berkata **"Hari ini libur"**: tidak ada yang perlu diisi, tidak ada pengingat. Kalau kamu tetap bekerja, tekan "Tetap bekerja hari ini"; penjualanmu tetap dihitung.
- Notifikasi (pengingat mulai kerja dan tutup hari) bisa diaktifkan di Akun. Di iPhone, aplikasi harus ditambahkan ke Layar Utama dulu.

## Untuk SPV

- **Ekspor data** sekarang ada untuk SPV: data operasional (penjualan tanpa nama dan nomor HP pelanggan, traffic, stok, hari kerja, peringkat, scorecard, klasifikasi). Data pelanggan, akun, KPI, target, dan log audit tetap hanya untuk Manager.
- **Klasifikasi manual**: SPV bisa memilih kelas sebuah toko dengan tangan (dengan catatan). Pilihan itu mengalahkan aturan sampai dikembalikan ke "Ikuti aturan".
- Di **Aktivitas** terlihat baris **Libur** untuk DA yang libur. Halaman Hari libur hanya bisa dilihat SPV.
- Notifikasi untuk SPV: DA belum mulai, temuan baru, scorecard rendah. Aktifkan di Akun.
- Nama toko di layar adalah nama Regenesis; nama Guardian tampil kecil di bawahnya.

## Untuk Manager

- **Klasifikasi toko**: aturan boleh memakai nama toko, kota, dan wilayah; tombol **Periksa dampak** menunjukkan toko mana yang berubah kelas sebelum aturan disimpan; tab **Nilai manual** berupa tabel yang bisa ditempel dari spreadsheet; tombol **Mengapa** memberi satu kalimat jawaban dan tidak lagi membuat halaman galat.
- **Libur untuk semua DA** (libur nasional) di halaman Hari libur. Untuk tanggal yang sudah lewat, alasan wajib jelas dan perubahannya dicatat. Hari libur yang tetap dikerjakan DA tidak lagi mengurangi target. Penjelasan lengkap: `docs/launch/SKEMA_HARI_LIBUR.md`.
- **Data traffic dari data history** (1 sampai 22 November) tampil **"Tidak tersedia"**, bukan 0, karena formulir lama tidak menanyakan angka lorong.
- **Impor laporan Guardian** menyebut bulan dan baris yang dicari kalau tidak ada yang cocok, jadi tidak lagi hanya "tidak bisa dibaca".
- **Tabel** di semua halaman: nama toko tidak lagi terpotong huruf demi huruf; tabel yang lebar bergeser di dalam kotaknya dengan kolom pertama tetap.
- KPI dan target sebaiknya mulai di tanggal peluncuran: KPI harian dan mingguan mulai **23 November 2026** (Senin), KPI bulanan mulai **1 Desember 2026**, supaya data history tidak ikut dinilai.
- Stok: produk yang belum dihitung di sebuah toko tidak tampil sebagai Habis.

## Untuk Superadmin

- **Ubah username** seseorang (menu baris di Pengguna), dengan alasan wajib. Akunnya sama, riwayat sama, sidik jari tetap berlaku; pemiliknya keluar dan masuk lagi dengan username baru.
- **Batas sesi** (idle dan lama maksimum) bisa diatur di Pengaturan.
- **Status notifikasi push** di Sistem: aktif atau tidak, pengirim otomatis berjalan atau tidak, jumlah perangkat. Kalau belum aktif di server, langkahnya ada di `docs/runbooks/PUSH_NOTIFIKASI.md`.
- **Akun peluncuran** disiapkan satu perintah, `pnpm launch:accounts`: akun Anda sendiri (`super-administrator`) berganti menjadi Andiar Rinanda Agastya tanpa membuat akun kedua, SPV menjadi Sigit Pratomo, kelima DA dinonaktifkan sampai tanggal mulai, dan diaktifkan lagi di minggu pertama Desember.
- Langkah peluncuran lengkap, bernomor, dengan keluaran yang diharapkan dan cara kembali: `docs/runbooks/LAUNCH_PRODUCTION.md`. Aktivasi DA di Desember: `docs/runbooks/DA_ONBOARDING_DECEMBER.md`.

## Yang masih perlu Anda lakukan

- Mengisi nama Regenesis untuk sekitar 45 toko dan 17 produk yang belum punya (daftarnya keluar dari `pnpm master:names`).
- Mencoba notifikasi dan sidik jari di perangkat sungguhan (Android dan iPhone) bersama saya.
- Menjalankan peluncuran sesuai panduan, dimulai dari cadangan dan uji pemulihan.
