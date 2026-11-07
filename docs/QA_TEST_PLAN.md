# Rencana uji QA dan audit (Retail Tracker)

Untuk penguji manual. Urutannya sengaja berurutan: data disiapkan Manager, dipakai BA, dibaca SPV dan Manager,
lalu hak akses diuji silang. Centang tiap butir. Tulis temuan: langkah, hasil yang diharapkan, hasil nyata, tangkapan
layar, jam kejadian (supaya bisa dicocokkan dengan Log audit).

## 0. Persiapan

| | |
|---|---|
| Jalankan | `pnpm dev:up` lalu buka `http://localhost:3000` (atau alamat server uji) |
| Data contoh | `pnpm seed:dummy` (90 hari riwayat, 10 BA). Untuk uji dari kosong: `pnpm db:reset`, `pnpm db:seed`, `pnpm manager:create` |
| Akun contoh | kata sandi semua akun `Uriage-Contoh-2026`; `manager1`, `manager2`, `spv1`, `ba01` sampai `ba10`; kunci 2FA staf `JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP` (tambahkan manual di Google Authenticator) |
| Perangkat | BA: tablet Android Chrome (atau Chrome DevTools mode ponsel 390x844). Manager dan SPV: laptop. Siapkan satu ponsel untuk autentikator |
| Dua peramban | Pakai dua profil/jendela samaran: satu untuk Manager, satu untuk BA, supaya sesi tidak bertabrakan |
| Tulis catatan | Jam kejadian penting; log audit (`/dasbor/audit`) dipakai sebagai pembanding |

Catatan: BA hanya bisa membuka hari bila punya wilayah dan outlet. Data contoh sudah menyiapkannya.

---

## A. Sisi MANAGER, bagian 1: menyiapkan

### A1. Masuk dan 2FA (akun baru)
- [ ] Buat akun SPV baru (lihat A4), masuk sebagai akun itu: diminta ganti kata sandi, lalu **aktivasi 2FA empat langkah**.
- [ ] Langkah 1 "Pasang aplikasi", 2 "Pindai kode QR" (pindai dengan ponsel; coba juga **Salin kunci**), 3 ketik 6 angka, 4 kode pemulihan.
- [ ] Langkah 4: **Salin**, **Unduh** (cek isi berkas .txt), **Cetak** (pratinjau hanya memuat kode). Tombol **Selesai** mati sampai kotak "Saya sudah menyimpan" dicentang.
- [ ] Tombol **Kembali** antar langkah tidak membuat kunci baru (kunci sama di langkah 2).
- [ ] Salah ketik kode: pesan jelas, bisa mencoba lagi.
- [ ] Keluar, masuk lagi: diminta kata sandi lalu kode. Kode yang sama dipakai dua kali ditolak.
- [ ] Masuk dengan **kode pemulihan** (sekali pakai); pakai ulang kode yang sama ditolak.
- [ ] Kata sandi salah 5 kali: akun terkunci sementara dengan pesan berapa menit.
- [ ] Centang **Ingat perangkat ini** saat masuk: keluar, masuk lagi: kode tidak diminta. Halaman **Akun** menampilkan perangkat tepercaya; **Cabut** lalu masuk lagi: kode diminta. Masuk dengan kode pemulihan tidak menawarkan/mengingat perangkat.
- [ ] Ganti kata sandi dari **Akun**: semua perangkat lain keluar, perangkat ini tetap masuk, perangkat tepercaya terhapus.
- [ ] **Akun**: ganti tema (sistem, terang, gelap) tanpa muat ulang; cek Perangkat yang sedang masuk dan **Keluarkan**.

### A2. Pengaturan (`/dasbor/pengaturan`)
- [ ] Ubah ambang merah/hijau, batal 5 menit, lama ingat perangkat (0 = mati), selisih cocok-otomatis Guardian. Simpan: dialog konfirmasi, toast. Tinggalkan halaman dengan perubahan belum disimpan: peringatan.
- [ ] **Kembalikan ke bawaan**. Nilai tidak masuk akal (hurup, negatif, merah ≥ hijau) ditolak dengan pesan.
- [ ] Cek di **Log audit** ada catatan perubahan.

### A3. Data master (`/dasbor/master`)
- [ ] Buat Wilayah, Outlet (jam buka/tutup opsional), ubah, nonaktifkan. Nama ganda ditolak.
- [ ] Produk: ubah nama/range/barcode, nonaktifkan (produk nonaktif hilang dari hitungan stok baru). Barcode ganda ditolak.
- [ ] **Impor CSV** untuk wilayah, outlet, produk: mode periksa dulu, lalu jalankan; baris salah dilaporkan dengan nomor baris.

### A4. Pengguna (`/dasbor/pengguna`)
- [ ] Akun baru BA (wajib satu wilayah), SPV, Manager. Kata sandi sementara tampil **sekali**; **Salin** dan **Salin petunjuk login** (tempel di catatan: berisi alamat, nama pengguna, sandi).
- [ ] **Impor BA dari CSV**: periksa dulu, jalankan, **Unduh daftar (CSV)** (buka di Excel: sel sandi yang diawali `=` harus tampil sebagai teks).
- [ ] Filter peran/wilayah, cari nama. Kolom 2FA menampilkan Aktif/Belum aktif dengan ikon.
- [ ] Reset kata sandi, Reset 2FA (hanya Manager), Nonaktifkan/Aktifkan. Akun nonaktif: sesinya langsung mati; masuknya ditolak dengan pesan yang sama seperti kata sandi salah.
- [ ] Manager aktif terakhir tidak bisa dinonaktifkan; diri sendiri tidak bisa mengubah peran/status.

### A5. KPI dan target (`/dasbor/kpi`)
- [ ] Buat KPI tiap metrik (unit terjual, per produk/range, transaksi, unit per transaksi, hari aktif) dan periode (hari, minggu, bulan, rentang tanggal).
- [ ] Buat target: semua BA, satu outlet, satu BA, BA di outlet tertentu; bobot, batas atas skor, proporsional. Cek yang paling spesifik menang.
- [ ] Ubah target dengan tanggal berlaku ke depan: periode lalu tidak berubah. Tanggal lampau butuh centang **Koreksi surut** dan alasan.
- [ ] **Riwayat versi**, **Salin ke BA/outlet lain**, **Nonaktifkan**. Form belum tersentuh ditutup tanpa pertanyaan; form berisi ditutup dengan konfirmasi.

### A6. Hari libur (`/dasbor/hari-libur`)
- [ ] Tandai satu/banyak BA, rentang tanggal, alasan. Hapus tanda: konfirmasi lalu toast. Target proporsional memperhitungkannya (cek di Capaian).

---

## B. Sisi BA (tablet, login `ba01`)

### B1. Masuk pertama dan pemasangan
- [ ] Akun baru: ganti kata sandi wajib (aturan 10 karakter, sandi umum ditolak, tidak boleh memuat nama pengguna).
- [ ] Chrome > **Tambahkan ke layar utama**: ikon dan nama "Retail Tracker" tidak terpotong; buka dari ikon (mode aplikasi).
- [ ] Tema terang/gelap lewat tombol di atas.

### B2. Mulai hari kerja (`/ba/mulai`)
- [ ] Hari Ini: tombol utama "Mulai hari kerja". Pilih outlet (outlet yang dipakai BA lain hari ini terkunci; "Terakhir kamu pakai" sudah terpilih).
- [ ] Hitung stok 31 produk per range. Angka awal dari stok akhir terakhir. **Sama seperti kemarin**, **Isi sisanya 0**.
- [ ] **Uji stok 0**: ketuk **-** sampai 0; ketik 0; produk berisi 0 tampil "Kosong" dengan ikon, berbeda dari "belum dihitung". Tombol Mulai aktif hanya bila semua produk punya angka (0 sah). Coba mulai dengan semua 0.
- [ ] Angka negatif, desimal, di atas batas: ditolak jelas. Pindah halaman dengan hitungan belum selesai: peringatan.

### B3. Catat penjualan (`/ba/jual`)
- [ ] Cari produk, saring per range, ketuk produk, atur jumlah (+ / - / ketik; maksimal 50). Produk berstok awal 0 ada penanda halus tetapi tetap bisa dijual.
- [ ] **Simpan transaksi** (tanpa dialog), jam server tercatat. Satu pelanggan satu transaksi.
- [ ] **Batalkan** langsung setelah simpan (toast/panel, 5 menit, tanpa alasan). Setelah 5 menit: batal lewat Riwayat dengan alasan.
- [ ] Ketuk Simpan dua kali cepat: tetap satu transaksi.
- [ ] Target sentuh nyaman (≥ 48 px), satu tangan.

### B4. Offline
- [ ] Matikan Wi-Fi/data (atau DevTools offline). Catat 3 penjualan: indikator "Offline, N menunggu terkirim". Nyalakan: terkirim berurutan, "Semua tersimpan", toast "Kembali online".
- [ ] Offline lalu **Keluar akun**: dialog memperingatkan catatan yang menunggu. Jangan hapus data Chrome saat menunggu.
- [ ] Sesi dicabut dari perangkat lain saat ada antrean: dialog "Sesi berakhir"; antrean tetap, terkirim setelah masuk dengan akun yang sama.
- [ ] Offline ganti jam perangkat ±beberapa jam: jam transaksi di server tetap jam server.

### B5. Performa dan Riwayat
- [ ] `/ba/performa`: kartu Hari ini/Minggu ini/Bulan ini dengan capaian, target, persen, status (warna + ikon + kata), skor gabungan. Tidak ada nama BA lain.
- [ ] `/ba/riwayat`: per hari stok awal, stok akhir, transaksi; batal beralasan hanya hari yang sama; hari lalu hanya baca.

### B6. Selesai hari kerja
- [ ] "Selesai hari kerja": hitung stok akhir mulai kosong (0 sah), konfirmasi "Ya, tutup hari kerja". Setelah itu tidak bisa menjual.
- [ ] **Lupa menutup kemarin**: biarkan satu hari terbuka (atau minta penguji Manager membuat kondisi itu), besok mulai hari baru: boleh; hari lama tampil belum ditutup.
- [ ] Layar kecil 320 px dan rotasi tablet: tidak ada tombol saling menimpa atau guliran ke samping.

---

## C. Sisi SPV (login `spv1`)

- [ ] Masuk dengan 2FA. Menu dasbor lengkap kecuali yang bukan haknya.
- [ ] **Ringkasan**: filter satu baris (Bulan ini, Semua wilayah...), tombol Filter, **Terapkan**, **Atur ulang**; panel Hari ini live (jual dari tablet BA, muncul ≤ 15 detik tanpa muat ulang); grafik, **Lihat sebagai tabel**; peringkat BA/outlet/wilayah/produk.
- [ ] **Ekspor** CSV dan Excel (buka di Excel; nama BA/alasan batal yang diawali `=` tampil sebagai teks). Menekan ekspor berulang cepat: "Tunggu N dtk".
- [ ] **Capaian**: skor dan KPI per BA, klik nama untuk rincian; warna selalu disertai kata.
- [ ] **Penjualan**: melihat log; tombol Batalkan/Koreksi/Tambah/Koreksi stok/Buka kembali/Tutup atas nama BA **tidak ada** untuk SPV.
- [ ] **Perlu dilihat**: tandai Dilihat/Abaikan (toast Urungkan). Tanda hanya informasi.
- [ ] **Verifikasi**: hanya melihat hasil (tanpa unggah).
- [ ] KPI/Hari libur: hanya melihat. Pengguna: hanya akun BA (buat, reset sandi, nonaktifkan); Manager/SPV tidak tampil atau ditolak.
- [ ] Tidak ada menu Data master, Pengaturan, Log audit. Ketik alamatnya langsung: halaman "tidak punya akses" (403).

---

## D. Sisi MANAGER, bagian 2: meninjau dan mengoreksi

### D1. Penjualan dan hari kerja (`/dasbor/penjualan`)
- [ ] **Batalkan** transaksi (alasan wajib ≥ 3 huruf), **Koreksi** (diganti transaksi baru, yang lama tetap terlihat batal), **Tambah transaksi** terlewat.
- [ ] **Koreksi stok** awal/akhir hari (alasan wajib). **Buka kembali** hari tertutup: BA bisa menghitung ulang dan menutup.
- [ ] **Tutup atas nama BA** untuk hari yang terlupa (alasan wajib; tanpa stok akhir). Hari berikutnya BA tidak mendapat isian stok kosong.
- [ ] Semua tercatat di Log audit (sebelum/sesudah, alasan, pelaku).

### D2. Perlu dilihat (anomali)
- [ ] Picu: stok akhir > stok awal dengan penjualan (tambahan stok), banyak transaksi < 1 menit, jual di luar jam outlet, stok awal 0 dengan klaim, hari tidak ditutup 2 hari. `pnpm anomalies:run` untuk menghitung ulang cepat.

### D3. Verifikasi Guardian (`/dasbor/verifikasi`)
- [ ] Unggah `docs/contoh_laporan_guardian.csv` (bulan sesuai), petakan kolom (disarankan otomatis), **simpan templat**.
- [ ] Unggah `docs/contoh_laporan_guardian_berantakan.csv` dan `.xlsx` (judul laporan, TOTAL, retur, tanggal serial, banyak lembar: pilih lembar; centang *isi turun* bila perlu): ringkasan "Yang tidak dihitung" muncul dengan jumlahnya.
- [ ] Unggah `docs/contoh_laporan_guardian_pivot.xlsx`: pesan format pivot belum didukung beserta cara mengubahnya; tombol Lanjut mati.
- [ ] Cocokkan nama: outlet baru selalu perlu konfirmasi; produk "50 ml" vs "150 ml" tidak cocok otomatis; saran dengan kata pembeda tebal; jawaban diingat untuk bulan berikutnya.
- [ ] Selesaikan: bulan **Final**; sebelumnya angka berlabel Sementara. Hasil: Sesuai/Melebihi/Tidak ada di laporan. Teks "membatasi, bukan membuktikan" terlihat.
- [ ] Berkas salah (.exe, zip dinamai .csv, > 5 MB): ditolak dengan pesan.

### D4. Log audit (`/dasbor/audit`)
- [ ] Filter aksi/objek; rincian sebelum-sesudah; tidak ada tombol ubah/hapus; tidak ada kata sandi/token di rincian.

---

## E. Uji silang hak akses dan ketahanan (semua sisi)

- [ ] BA mengetik `/dasbor`: halaman 403 dengan tombol "Ke Hari Ini". SPV membuka `/dasbor/pengaturan`: 403.
- [ ] Tanpa masuk: semua halaman mengarah ke `/login`. Halaman tidak ada: 404 ramah.
- [ ] Dua BA memilih outlet yang sama di hari yang sama: yang kedua ditolak.
- [ ] Matikan server/DB (`pnpm dev:down`) saat BA membuka layar: halaman "gangguan" yang menunggu dan pulih sendiri; catatan BA tidak hilang.
- [ ] `MAINTENANCE=on`: halaman pemeliharaan 503.
- [ ] Mode gelap dan terang di semua halaman; reduce motion di sistem operasi: tidak ada animasi.
- [ ] Papan ketik: Tab di halaman masuk, dialog mengunci fokus dan Esc menutup, fokus terlihat.
- [ ] Layar 320, 390, 800x1280, 1280x800, 1920x1080: tidak ada teks terpotong/saling menimpa.
- [ ] Teks bebas berisi `<script>`/`=1+1` (nama wilayah, alasan batal): tampil sebagai teks, ekspor aman.

---

# Audit: yang masih kurang

Jujur: tidak ada bug terbuka yang saya ketahui di fungsi inti. Semua tes otomatis hijau (398 unit, 877 integrasi, 215
e2e), 16 temuan keamanan sudah diperbaiki. Namun saya tidak bisa menjamin bebas bug; hal di bawah adalah yang saya
ketahui, terbagi menurut jenisnya.

## 1. Belum diuji sama sekali (risiko terbesar)
1. **Tablet BA sungguhan** (sentuhan, kecepatan Chrome tablet itu, versi Chrome lama, cahaya toko, label ikon layar utama).
2. **Pindai QR 2FA** dengan aplikasi autentikator nyata dan **cetak kode pemulihan ke kertas**.
3. **Cloudflare Tunnel / Caddy dengan domain nyata** (alamat klien `TRUSTED_PROXY`, HTTPS, penolakan `TRUSTED_PROXY` salah).
4. **Server Ubuntu nyata** (diuji di Docker Desktop Windows).
5. **Format laporan Guardian asli**: pemetaan fleksibel dan diuji dengan berkas berantakan buatan, bukan berkas asli.
6. **Firefox dan Safari** (tablet BA memakai Chrome, jadi prioritas rendah); pembaca layar manual (hanya axe otomatis).
7. **Jaringan seluler toko** dan beban di atas 100 penulis serentak.

## 2. Keterbatasan yang diketahui (bukan bug, tetapi mungkin ingin diubah)
- Satu BA per outlet per hari; tidak ada dua BA di outlet ramai.
- Live memakai polling 15 detik, bukan push server.
- Tidak ada email: lupa sandi diselesaikan oleh Manager/SPV; ponsel + kode pemulihan hilang: reset 2FA oleh Manager atau CLI.
- BA tidak bisa mengubah transaksi; hanya batal lalu catat ulang (5 menit tanpa alasan, sesudahnya dengan alasan, hari yang sama).
- "Tutup atas nama BA" menutup tanpa stok akhir; stok akhir bisa ditambahkan Manager lewat Koreksi stok.
- Stok tidak dikelola (restock/retur/harga tidak ada, sesuai spesifikasi), jadi penjualan untuk produk bersaldo 0 dibolehkan dan hanya diberi penanda/anomali.
- Cadangan harian ada di server yang sama; **menyalin keluar server harus dilakukan manual**.
- Pembatas laju di memori satu proses: bila nanti ada banyak replika, harus dipindah ke basis data (`docs/SCALING.md`).
- Laporan Guardian format pivot (produk di baris, outlet di kolom) belum dibaca; dijelaskan cara mengubahnya.
- Hanya bahasa Indonesia.
- Tidak ada pipeline CI; semua uji dijalankan manual (`pnpm verify`, `pnpm verify:e2e`).
- Tabel lebar di ponsel berupa tabel yang bisa digulir, bukan kartu.

## 3. Cacat kecil / kekurangan yang saya ketahui
| # | Hal | Dampak |
|---|---|---|
| 1 | Dasbor: pada Fast 3G + CPU 4x ada 12 long task (terpanjang 1,1 detik) dan CLS 0,087; long task saat muat dasbor 657 ms (sebelumnya 371 ms) | Dasbor terasa berat di perangkat/jaringan sangat lemah; BA tidak terkena |
| 2 | Lonjakan 100 penulis serentak: p95 tulis penjualan 393 ms (ambang 300) | Jauh di atas beban nyata (13 orang); tidak ada galat |
| 3 | `TRACE` dijawab 500 polos oleh Next (tidak memantulkan isi); Caddy menolaknya, Tunnel tidak | Hanya bising di log |
| 4 | 405 tanpa header `Allow` (perilaku Next) | Tidak berdampak keamanan |
| 5 | Pada Docker Desktop Windows `docker stop` memutus unduhan yang sedang berjalan (hanya artefak platform; `docker kill -s TERM` bersih) | Tidak ada di server Linux |
| 6 | 57 temuan paket OS Debian (tanpa perbaikan tersedia) dan 1 advis `uuid` sedang di `exceljs` | Tidak terjangkau; bangun ulang citra tiap bulan dengan `--pull` |
| 7 | Catatan BA yang belum terkirim hilang bila data situs Chrome dihapus sebelum "Semua tersimpan" | Dijelaskan di panduan BA; tidak bisa dicegah oleh aplikasi |
| 8 | Bila saat offline outlet ternyata sudah dipakai BA lain, hari yang antre ditolak server dan tampil "gagal dikirim" | Perlu keputusan atasan; tidak ada penyelesaian otomatis |

## 4. Fitur yang sengaja tidak dibangun (SPEC bagian 13)
Pesanan/sales order, harga, promosi, faktur, manajemen stok, restock, retur, persetujuan, GPS, leads, notifikasi push,
UI pemindai barcode.

## 5. Usulan pengembangan berikutnya (urut manfaat)
1. Uji pilot di 2 sampai 3 tablet BA sebelum rilis penuh; catat temuan dengan daftar di atas.
2. Salin cadangan keluar server otomatis (misalnya ke penyimpanan kantor) dan pantau kegagalannya.
3. Peringatan "hari belum ditutup" untuk BA/SPV (notifikasi dalam aplikasi atau push) dan ringkasan harian untuk SPV.
4. Passkey (WebAuthn) sebagai alternatif kode 2FA; reset kata sandi mandiri bila email ditambahkan.
5. Dasbor lebih ringan di perangkat lemah (muat popover/dialog lambat, kartu menggantikan tabel di ponsel).
6. Pipeline CI (lint, tipe, tes, pemindaian) pada setiap perubahan.
7. Dukungan format pivot Guardian dan impor langsung dari berkas asli setelah contoh nyata diperoleh.
8. Pemilih dua BA per outlet bila bisnis membutuhkannya (perubahan aturan inti, perlu keputusan).
9. Replika `app` dan penghitung laju di basis data bila pengguna naik beberapa kali lipat.

Dokumen terkait: `docs/PANDUAN_PENGGUNA.md` (panduan dua halaman), `docs/REPORT_REVISI_1.md` (bukti dan angka),
`docs/TESTING.md` (tes otomatis), `docs/reports/SECURITY_REPORT.md` (keamanan), `docs/SCALING.md` (kapasitas).


## Tambahan Revisi 2 (Tractivity): yang baru dites

Akun demo sama seperti di atas. Jalankan `pnpm dev:up` lalu `pnpm purge:dummy` dan `pnpm seed:dummy` supaya data
contoh punya pelanggan, data traffic dan hitungan stok SPV.

### Tampilan dan merek
| # | Langkah | Hasil yang benar |
|---|---|---|
| R1 | Buka aplikasi di peramban baru (atau jendela samaran), meski perangkat memakai mode gelap | Halaman masuk **terang**; nama **Tractivity** sejajar dan di tengah dengan logo Regenesis hijau; di bawahnya "Regenesis Retail Productivity Tracker" kecil dan abu-abu |
| R2 | Ketuk ikon bulan di pojok | Beralih ke gelap, logo menjadi putih; ketuk lagi kembali terang. Hanya dua pilihan |
| R3 | Lihat semua tombol, tautan dan status | Hijau perusahaan (#17A57F); tidak ada biru; teks di atas tombol hijau gelap dan terbaca |
| R4 | Tab peramban dan "Tambahkan ke layar utama" | Nama Tractivity, ikon burung putih di ubin hijau |
| R5 | Login dan Kode autentikasi | Hanya judul, bidang, tombol, satu baris bantuan kecil abu-abu |
| R6 | Dasbor, gulir halaman Ringkasan, Penjualan, Data traffic | Baris filter **tidak** ikut melayang; tidak ada jendela filter; ganti wilayah langsung berlaku |

### BA
| # | Langkah | Hasil yang benar |
|---|---|---|
| R7 | Jual: layar pertama | Menanyakan nama dan nomor HP pelanggan, tombol Lanjut mati sampai keduanya terisi, ada "Lewati, pelanggan tidak berkenan" |
| R8 | Isi nomor "12345" | "Nomor HP belum benar" |
| R9 | Isi "0812 3456 7890" | Lanjut ke produk; di atas daftar ada nama pelanggan dan Ubah; simpan lalu "Pelanggan: nama" |
| R10 | Lewati | Transaksi tetap tersimpan; riwayat menyebut pelanggan tidak dicatat |
| R11 | Mode pesawat, catat transaksi dengan pelanggan, nyalakan sinyal | Terkirim sekali, nama dan nomor ikut |
| R12 | Traffic: isi datang 30, di-approach 45 | Ditolak ("tidak boleh lebih dari orang yang datang"); perbaiki lalu simpan, muncul jam tersimpan dan jam diambil |
| R13 | Simpan lagi dengan angka baru | Versi baru; di dasbor Manager tampil dua versi |
| R14 | Performa saya | Skor besar dengan penanda batas merah dan hijau, pilih Hari ini, Minggu ini, Bulan ini; tiap KPI satu baris dengan bilah |

### SPV
| # | Langkah | Hasil yang benar |
|---|---|---|
| R15 | Stok toko, Cek stok toko, pilih toko | Daftar produk dengan hitungan terakhir di sampingnya; simpan butuh minimal satu produk |
| R16 | Isi 1 dan 9, centang Sarankan restock, simpan | Tersimpan; Manager langsung melihat toko itu "Perlu restock" di atas |
| R17 | Coba buka Ekspor data dan Pengaturan | 403 (tidak punya akses) |
| R18 | Data traffic dan Penjualan | Bisa dibaca; nomor HP pelanggan **tidak** terlihat |

### Manager
| # | Langkah | Hasil yang benar |
|---|---|---|
| R19 | Penjualan | Kolom Pelanggan: nama dan nomor; "Tidak berkenan dicatat" untuk yang dilewati; jam diambil di bawah jam dicatat |
| R20 | Data traffic | Corong (datang, di-approach, melihat-lihat, membeli) dengan persen; tabel per hari; "Selisih" bila angka kasir dan catatan BA berbeda; tombol Versi membuka riwayat |
| R21 | Stok toko dan Ringkasan | Toko Perlu restock dan Menipis paling atas; batas menipis diatur di Pengaturan |
| R22 | Capaian | Kartu per BA (skor besar, bilah, KPI yang bisa dibuka), ringkasan hijau, kuning, merah, urutan bisa diganti |
| R23 | Ekspor data, Unduh semua (Excel) | Satu berkas, satu lembar per jenis data, termasuk Pelanggan, Data traffic, Stok toko, Pengguna, Log audit |
| R24 | Buka Log audit | Ada "export.downloaded" dengan penanda data pribadi; nomor HP tidak ada di log |
