# Laporan Revisi 3: pilot dengan data nyata

Tanggal 9 November 2026. Keputusan D105 sampai D119 (`docs/DECISIONS.md`). Ditulis untuk pemilik aplikasi.

## 1. Kesimpulan

Aplikasi sudah memakai **data nyata** (4 BA, Manager Ari Sulistianti, SPV "John Doe", 18 wilayah, 73 outlet,
31 SKU; penjualan kosong) dan tidak ada lagi data atau akun demo di basis data. Tampilan disatukan (huruf, warna,
ukuran, tinggi kontrol, judul halaman, tabel 20 baris), dashboard di laptop tidak lagi punya header, dan semua 24
permintaan sudah dikerjakan (bagian 2). Alur hari pertama akun nyata sudah dijalankan di peramban sungguhan: BA
mengganti kata sandi lalu mulai hari kerja dan mencatat penjualan; Manager dan SPV mengganti kata sandi lalu memasang
2FA. Pengujian otomatis: bagian 5. Hal yang **belum** diuji dan yang perlu Anda putuskan sebelum pilot: bagian 6 dan 7.

## 2. Permintaan satu per satu

| # | Permintaan | Hasil |
|---|---|---|
| 1, 8, 23 | Warna, GSM, kontras terang dan gelap | Satu sistem warna (D107): satu keluarga netral mint, hijau merek `#17A57F` hanya sebagai isi, teks di atas hijau gelap, teks hijau di permukaan `#0B6A50` (terang) atau `#4FDCB4` (gelap), status dari token yang sama. Setiap pasangan warna diuji kontrasnya (`tokens-contrast.test.ts`), dan axe memeriksa setiap layar di kedua tema (`a11y.spec.ts`). |
| 2 | Huruf Fredoka dan Quicksand | Dipilih Fredoka (judul, merek, angka besar) dan Quicksand (teks) karena bentuk bulatnya cocok dengan claymorphism; angka dalam kolom memakai digit Montserrat karena kedua huruf tidak punya angka tabular (diukur) (D106). Berkas lokal, tanpa CDN. |
| 3, 16 | Ukuran huruf, perataan, kerapian header dan pembungkus | Satu skala ukuran (13 sampai 48 px, tak ada teks di bawah 13 px). Setiap halaman memakai `PageHeader`; kartu berjudul memakai `Section` atau `Panel` dengan judul di dalam kartu: masalah judul yang terpotong di tepi kartu pada halaman Pengaturan hilang. Kontrol dashboard satu tinggi (44 px) sehingga chip, dropdown dan tombol sejajar (D113). Pemeriksa tabrakan (`fit.spec.ts`) berjalan di 8 ukuran layar, dua tema. |
| 4, 14, 19, 20 | Halus, animasi, skeleton, visual memuat | Bilah progres di atas layar, kerangka berbentuk isi sebenarnya (kartu angka, tabel, grafik, daftar, formulir), tombol dengan pemintal, halaman masuk dengan fade, daftar bergulir bertahap, tekan mengecil, kotak centang dan akordeon beranimasi, tema berganti dengan View Transitions. Semua berhenti bila pengguna memilih mengurangi gerak (D109). |
| 5, 6, 24 | Data nyata, fungsi nyata, hapus data demo dan percobaan | `pnpm pilot:init` memuat data nyata (bagian 4). Basis data pengembangan direset: nol baris demo. Sisa percobaan di folder proyek (tangkapan layar, daftar kata sandi demo, unduhan) dihapus. `seed:dummy` tetap sebagai alat pengembangan yang menolak berjalan di server. Halaman uji galat hanya ada bila `E2E_ROUTES=on` (tidak pernah di server). |
| 7 | Dasbor ringkasan | Ringkasan berfungsi dengan data nyata dan kosong: keadaan kosong di tiap panel, rata-rata tanpa data tampil strip, dan panel **Langkah awal** untuk Manager (KPI dan target, BA masuk pertama, penjualan pertama) yang hilang sendiri (D115). Dicoba dengan satu hari BA nyata. |
| 9 | Format laporan baku | Semua Excel: kepala hijau, filter, format angka per kolom, properti berkas, dan lembar Info (siapa, kapan, periode); nama berkas seragam; cetak dengan kepala berisi logo, pencetak dan waktu (D119, D112). |
| 10 | Logo | Hanya burung phoenix dan nama Tractivity dengan anak judul; satu berkas topeng CSS sehingga ukuran dan warnanya selalu sama dan mengikuti tema (D111). |
| 11, 12 | Dropdown dan pemilih tanggal | `Dropdown` (daftar yang bisa dicari, lembar dari bawah di ponsel, papan ketik) dan `DateField` (kalender Senin awal pekan, bulan dan tahun, batas tanggal). Peramban `<select>` dan input tanggal dilarang oleh `check:rules` (D108). |
| 13 | Header dashboard | Di laptop tidak ada header. Sakelar **Mode gelap** ada tepat di bawah logo di sidebar, "Akun" memakai entri menu yang sudah ada, nama dan peran pengguna di dasar sidebar. Di ponsel header hanya logo dan tombol tema. Pemilik menulis "sidebar kanan": dipakai sidebar yang sudah ada (di kiri). Mudah dipindah bila memang ingin di kanan. |
| 15 | Nama aplikasi | Tractivity di mana-mana: nama dan anak judul dari satu berkas, manifest dan judul halaman, penerbit aplikasi autentikator, basis data, peran basis data, proyek dan gambar Docker, cookie, header, nama berkas cadangan (D105). `check:rules` menolak nama lama. |
| 17 | Paginasi 20 | Semua tabel maksimal 20 baris per halaman dengan nomor halaman; daftar dari server dimuat bertahap ke tabel yang sama (D110). |
| 18 | Visualisasi data | Grafik garis lurus dengan periode berjalan putus-putus, grafik batang yang menyorot bulan terbaru dan memberi nilai, corong Data Traffic bernama, tabel tersembunyi untuk pembaca layar, keadaan kosong (D114). |
| 21 | Kecepatan | Huruf dimuat awal dan di-cache setahun, ikon di-cache, grafik dimuat malas, kerangka mencegah halaman bergeser (CLS), muat ulang diam-diam pada panel langsung. Angka terukur di bagian 5. Belum dibuat: cache "basi lalu segarkan" untuk data (bagian 6). |
| 22 | Tautan rusak | `links.spec.ts` membuka setiap halaman setiap peran dan mengikuti setiap tautannya (D118). Menu tiap peran terbukti tidak menawarkan halaman terlarang. |

## 3. Rekomendasi dari gambar Instagram

| Rekomendasi | Status |
|---|---|
| Tombol mode gelap, animasi memuat, hover, lewati ke konten, tampilkan kata sandi, status berhasil dan galat, jendela konfirmasi | Ada |
| Tombol salin, tanggal diperbarui | Ada (salin petunjuk login dan kode; "Diperbarui 13.52" di panel langsung) |
| Stylesheet cetak | Ditambah (D112) |
| FAQ yang membuka di tempat | Ditambah: halaman Bantuan (D117) |
| Menu perintah dan petunjuk pintasan | Ditambah: Ctrl K (D117) |
| Skeleton, angka tabular, judul seimbang, safe area, kode sekali pakai, kunci idempotensi (`client_uuid`), perluasan area sentuh, undo toast, View Transitions (tema) | Ada atau ditambah |
| Bilah progres gulir, sudut berkelanjutan (squircle) | Tidak dibuat: tidak berguna untuk aplikasi data, dan dukungan peramban tablet belum pasti |
| Cache "basi lalu segarkan", geser untuk menutup lembar, pembaruan optimistis di dashboard | Tidak dibuat (bagian 6). Penjualan BA sudah langsung tersimpan di tablet lewat antrean lokal |
| HSTS, CSRF, sesi direset saat kata sandi berubah, cookie aman, batas laju, batas ukuran dan jenis berkas unggahan, kunci akun, log peristiwa keamanan, izin basis data minimal | Sudah ada sejak tahap sebelumnya dan masih diuji (HSTS aktif di balik HTTPS di produksi) |

## 4. Data nyata

- Sumber: berkas Excel "Database BA URIAGE AND STORE.xlsx" (lembar COVERAGE BA); 31 SKU dari daftar harga Guardian
  (sama dengan `data/uriage_products_seed.csv`).
- Isi: 18 wilayah, 73 outlet (enam baris area daring dilewati: GUARD ECOMM dan sejenisnya), 4 BA (Nino di BOGOR,
  Desi di JAKARTA PUSAT, Syafika Yahya di JAKARTA BARAT, Bobi Sakadewo di JAKARTA SELATAN), Manager Ari Sulistianti
  (`ari.sulistianti`), SPV John Doe (`john.doe`, nama sementara). Penjualan, KPI, target dan hari libur kosong.
- Cara: `pnpm pilot:init -- --master "Database BA URIAGE AND STORE.xlsx" --apply --credentials-out secrets/akun-pilot.csv`
  (periksa dulu tanpa `--apply`). Di server: `docs/DEPLOY.md` bagian 9. Aman diulang; menolak basis data berisi data demo.
- Kata sandi sementara ada di `secrets/akun-pilot.csv` (diabaikan git). Bagikan lalu hapus berkasnya. Setiap orang
  mengganti kata sandi saat masuk pertama; Manager dan SPV lalu memasang 2FA dan menyimpan kode pemulihan.
- Nama wilayah dan outlet ditulis HURUF BESAR seperti di berkas Excel (sama dengan laporan Guardian); tidak diubah.

## 5. Pengujian

| Lapisan | Hasil |
|---|---|
| `pnpm verify` | lulus seluruhnya: pemeriksa aturan, lint Biome (498 berkas), typecheck, build produksi |
| Unit | 446 lulus (34 berkas): termasuk format Excel baku, kalender, aturan pemindaian baru, kontras token |
| Integrasi (PostgreSQL 18, Testcontainers) | 984 lulus (18 berkas) pada `pnpm verify`, ditambah 1 tes baru (status Langkah awal) yang lulus sendiri: termasuk matriks otorisasi tiap rute dan ekspor |
| E2E Playwright (ponsel dan desktop, build produksi) | 246 lulus pada putaran penuh (0 gagal), lalu 63 lulus pada putaran ulang spec yang terdampak setelah perubahan terakhir, 26 dilewati sesuai rancangan (tes yang hanya untuk satu proyek), 2 tes waktu tema lulus pada percobaan ulang (bagian 6) |
| Alur nyata di peramban sungguhan (server pengembangan, data nyata) | BA: masuk dengan kata sandi sementara, wajib ganti, mulai hari kerja (31 produk), 2 penjualan. Manager dan SPV: ganti kata sandi, 2FA dengan kode TOTP, kode pemulihan, masuk Ringkasan. Tanpa galat konsol. Basis data lalu direset lagi ke keadaan awal. |

Putaran e2e pertama menemukan 14 kegagalan yang semuanya diperbaiki: layar 320 px menggulir ke samping dan bilah bawah
terlalu tinggi (label menu membungkus), kolom aksi tabel terpotong (kini menu "aksi lain"), Ekspor yang kini berupa menu,
huruf yang kini boleh di-cache oleh service worker, dan tes lama yang masih memakai kontrol bawaan peramban. Satu bug
nyata juga ditemukan lewat server pengembangan, bukan tsc: dua berkas dengan `'use client'` yang tergeser oleh impor
otomatis.

Tes baru: `links.spec.ts` (tautan), `controls.spec.ts` (dropdown, kalender, halaman 20 baris, rangka dashboard, Ctrl K,
Bantuan), `export-format.test.ts` (Excel baku), aturan pemindaian untuk `<select>` dan input tanggal.

### Kecepatan (`pnpm tools:perf`, CPU 4 kali lebih lambat, jaringan lokal; `docs/revisi-3/`)

| | Telepon, Hari Ini BA | Revisi 1 (29 Okt) | Tablet lanskap, Ringkasan | Revisi 1 |
|---|---|---|---|---|
| JavaScript saat muat | 229.663 B (batas 230.069 B) | 225.336 B | 281.245 B | 251.295 B |
| Muat selesai | 0,9 sampai 1,3 dtk | 0,74 dtk | 1,35 dtk | 1,04 dtk |
| LCP | 1,7 sampai 2,5 dtk | 1,76 dtk | 1,4 dtk | 1,06 dtk |
| CLS | 0 | 0 | 0 | 0 |

Jujur: halaman Hari Ini BA setara dengan Revisi 1 pada pengukuran terbaik dan sampai sekitar 40 persen lebih lambat pada
yang terburuk (sebagian karena fitur Revisi 2 yang ikut bertambah di halaman itu); dasbor lebih berat karena panel dan
kontrol baru. Dua perbaikan dibuat di putaran ini: huruf angka Montserrat dipotong menjadi sepuluh digit (38 KB menjadi
9 KB, tes `fonts.test.ts`) dan dipasang preload, dan panel Langkah awal dihitung di server (tanpa tiga permintaan
tambahan dan tanpa halaman bergeser: CLS dasbor turun dari 0,05 ke 0). Perlu diketahui: LCP halaman BA sebagian besar
adalah saat huruf web menggantikan huruf cadangan; tanpa huruf web ia 0,3 sampai 0,5 dtk. Kecepatan data (API) tidak
diubah putaran ini.

## 6. Belum dijalankan, belum ada, atau terbatas (jujur)

- **Belum dijalankan** di putaran ini: Strix (butuh kunci LLM dan keputusan Anda), Semgrep, Trivy, ZAP, Schemathesis, uji
  beban baru, Cloudflare Tunnel atau Caddy sungguhan, tablet BA sungguhan, dan pindai QR dengan aplikasi autentikator
  sungguhan (kode 2FA diuji dengan menghitungnya, bukan dengan memindai).
- **Tidak ada KPI dan target.** Itu keputusan bisnis Manager. Sampai dibuat, halaman Capaian kosong; panel Langkah awal
  mengingatkan. Buat sebelum atau pada hari pertama pilot.
- **SPV bernama "John Doe"** sampai nama aslinya diketahui (halaman Pengguna, Ubah).
- **Tidak ada cache "basi lalu segarkan"**: berpindah halaman dashboard memuat ulang datanya (dengan kerangka). Sudah
  cukup cepat di data pilot; bisa ditambah bila data membesar.
- **Lembar bawah tidak bisa digeser untuk menutup**; ditutup dengan tombol atau Esc.
- **Tes waktu tema pada ponsel dengan CPU diperlambat 4 kali** (`theme.spec.ts`) peka terhadap beban mesin: lulus
  sendirian dan lulus pada percobaan ulang saat mesin sibuk, gagal sesekali saat banyak tes berjalan bersamaan.
- Dev server Next menampilkan peringatan CSP "inline style" di konsol (khas mode pengembangan); build produksi bersih,
  dan setiap tes e2e gagal bila ada pelanggaran CSP.
- Berkas PDF daftar harga Guardian ikut tercatat di git sejak tahap awal. Isinya acuan harga (RRP), bukan data pengguna;
  hapus dari repositori bila Anda menganggapnya rahasia.

## 7. Daftar periksa sebelum pilot besok

1. Di server: `docker compose ... up -d --build`, lalu `pilot:init` (periksa, lalu `--apply`), sesuai `docs/DEPLOY.md`.
2. Bagikan kata sandi sementara dari `secrets/akun-pilot.csv` secara langsung; hapus berkas itu dan Excel dari server.
3. Manager dan SPV masuk, mengganti kata sandi, memasang 2FA, menyimpan kode pemulihan.
4. Manager membuat KPI dan target (Capaian), menandai hari libur bila ada, mengganti nama "John Doe" menjadi nama SPV.
5. Tiap BA masuk di tabletnya, mengganti kata sandi, memasang aplikasi (menu Chrome, Instal aplikasi), lalu mencoba
   Mulai hari kerja. Halaman Bantuan menjelaskan langkahnya.
6. Pastikan cadangan harian berjalan (`docker/ops/backup.sh`, lihat bagian 10 `docs/DEPLOY.md`) dan uji pulih sekali.
7. Simpan nomor orang yang bisa dihubungi BA saat ada kendala (halaman Bantuan menyebut Manager atau SPV).
