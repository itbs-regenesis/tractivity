# Cara kerja skema hari libur

Untuk pemilik aplikasi. Setiap kalimat di bawah sudah dibuktikan oleh tes `tests/integration/days-off.test.ts` (dijalankan ulang tiap `pnpm verify`),
bukan hanya dibaca dari kode.

## Prinsipnya

**Hari libur berarti tidak ada kewajiban dan tidak ada peringatan.** Seorang DA yang tercatat libur tidak perlu mengisi apa pun, tidak
diingatkan, tidak dilaporkan ke SPV sebagai "belum mulai", tidak menimbulkan temuan, dan targetnya dikurangi sebanyak hari liburnya
(bila target itu dibuat "proporsional"). Kalau ia tetap bekerja, kerjanya dihitung dan tidak ada yang menghalanginya.

## Siapa yang bisa membuat atau menghapus hari libur

| Peran | Melihat | Membuat dan menghapus |
|---|---|---|
| DA | hanya hari liburnya sendiri (layar Hari Ini berkata "Hari ini libur") | tidak |
| SPV | semua, di halaman Hari libur dan di Aktivitas | tidak (hanya melihat) |
| Manager | semua | ya |
| Superadmin | semua | ya |

Halaman: **Hari libur** di menu Kendali. Server menolak SPV dan DA dengan kode 403 walaupun menunya disembunyikan.

## Apa yang dilakukan sistem

| Keadaan | Yang dilakukan sistem | Siapa melihat apa |
|---|---|---|
| DA libur dan tidak melakukan apa-apa | Tidak ada pengingat mulai kerja, tidak ada pengingat tutup hari, tidak ada kabar "DA belum mulai" ke SPV dan Manager, tidak ada temuan (temuan hanya lahir dari hari kerja yang dibuka). | DA: kartu "Hari ini libur. Hari libur: tidak ada yang perlu diisi". Staf: baris "Libur" di Aktivitas, tanpa toko. |
| DA libur dan tetap bekerja | Boleh. DA bisa membuka hari kerja, mencatat penjualan, menutup hari. Tidak ada galat. Penjualan dihitung penuh. Hari itu **tidak lagi dikurangkan** dari target (dianggap hari kerja). | DA: catatan "Hari ini tercatat libur, tetapi kamu bekerja". Staf: hari kerja biasa dan baris Libur. |
| Hari libur dibuat setelah DA membuka hari | Berhasil. Hasil penandaan menyebut berapa hari yang ternyata DA tetap bekerja ("overridden"). Pengingat tutup hari tetap datang, karena hari kerjanya terbuka. | Manager: pesan "n hari di antaranya DA tetap bekerja". |
| Hari libur di masa lalu (mundur) | Berhasil, tetapi alasan wajib minimal 5 huruf, layar memberi peringatan, dan catatan audit memuat tanda `retroactive`. Target yang sudah berjalan ikut berubah. | Manager: peringatan di formulir. Audit: alasan, siapa, kapan. |
| Tanggal sama ditandai dua kali, atau rentang yang bertumpuk | Tiap hari hanya dibuat satu kali. Hasilnya menyebut berapa yang baru dan berapa yang sudah ada. | Manager: "n hari ditandai, m sudah ada sebelumnya". |
| Rentang beberapa hari | Satu penandaan boleh sampai 120 hari berturut-turut, per DA. | Daftar per tanggal di halaman Hari libur. |
| Libur nasional untuk semua | **Libur untuk semua DA** menandai semua DA yang aktif saat itu, dengan satu alasan dan satu catatan audit. DA yang ditambahkan kemudian tidak ikut; tandai manual bila perlu. | Manager dan Superadmin. |
| Target proporsional | Target dikali (hari kerja dibagi hari dalam periode). Hari libur tanpa kerja mengurangi, hari libur yang dikerjakan tidak. Metrik rasio (misalnya unit per transaksi) tidak diubah. Bila seluruh hari periode libur, tidak ada yang dinilai (bukan nol). | DA dan staf: "n hari libur diperhitungkan" di kartu KPI. |
| Jadwal DA yang jarang bekerja pada hari tertentu | Pengingat juga tidak dikirim pada hari mingguan yang tidak pernah dikerjakan DA dalam 4 minggu terakhir (aturan yang sudah ada, tanpa tanda libur). | Hanya DA. |
| Libur dari formulir lama (impor riwayat) | Ditulis sebagai baris hari libur biasa, jadi semua perlakuan di atas berlaku sama. | Sama. |

## Yang tidak dilakukan sistem

- Tidak ada persetujuan atau pengajuan cuti oleh DA. Hanya Manager dan Superadmin yang menandai.
- Hari libur tidak memblokir pembukaan hari kerja, tidak menghapus penjualan, dan tidak mengubah apa pun yang sudah tercatat.
- Tidak ada libur berulang otomatis (misalnya setiap Minggu). Tanda dibuat per tanggal.
- Menghapus tanda libur menghitung ulang target proporsional dengan hari itu sebagai hari kerja.

## Yang diperbaiki di Revisi 8

Sebelum Revisi 8 layar DA tidak tahu hari itu libur, Aktivitas tidak menampilkannya, tidak ada cara menandai libur nasional sekaligus, alasan
untuk hari lampau boleh dua huruf, dan hari libur yang tetap dikerjakan masih mengurangi target. Semuanya sudah diubah dan diuji.
