# Indeks dokumentasi Tractivity

Dokumen dikelompokkan menurut pembacanya. Dokumen berbahasa Indonesia ditujukan bagi pemilik,
pengguna, dan pengelola server; dokumen teknis untuk pengembang berbahasa Inggris bila disebut.

## Untuk pemilik dan pengambil keputusan

| Dokumen | Isi |
|---|---|
| [`SPEC.md`](SPEC.md) | Permintaan pemilik apa adanya (versi 2) dan ringkasan tambahan Revisi 4 (Lampiran A) |
| [`DECISIONS.md`](DECISIONS.md) | Setiap keputusan yang diambil saat spesifikasi diam: apa, mengapa, cara mengubahnya (D1 sampai D180) |
| [`REPORT_MVP.md`](REPORT_MVP.md) | Yang sudah selesai, diputuskan, dibatasi, dan yang belum |
| [`REPORT_REVISI_1.md`](REPORT_REVISI_1.md) | Desain claymorphism, dialog, responsif, 2FA, ketahanan |
| [`REPORT_REVISI_2.md`](REPORT_REVISI_2.md) | Persiapan pilot: nama Tractivity, merek hijau, pelanggan, Data Traffic, kunjungan stok |
| [`REPORT_REVISI_3.md`](REPORT_REVISI_3.md) | Pilot dengan data nyata: tipografi, kontrol, `pilot:init` |
| [`REPORT_REVISI_4.md`](REPORT_REVISI_4.md) | Superadmin, scorecard, klasifikasi toko, stok realtime, shift, penyempurnaan UI dan keamanan |
| [`REPORT_REVISI_5.md`](REPORT_REVISI_5.md) | Koreksi tampilan, dua seed data, pengiriman dan pemindahan stok, kunjungan toko, ekspor baru |
| [`REPORT_REVISI_6.md`](REPORT_REVISI_6.md) | Halaman Wawasan, tren scorecard di Ringkasan, responsivitas semua peran |
| [`REPORT_REVISI_7.md`](REPORT_REVISI_7.md) | Tema terang di peramban gelap, notifikasi dorong, pemolesan |
| [`REPORT_REVISI_8.md`](REPORT_REVISI_8.md) | Peluncuran produksi: nama Regenesis, DA, passkey, offline, impor history, hari libur |
| [`AUDIT_REVISI_10.md`](AUDIT_REVISI_10.md) | Audit versi 1.0.0 sebelum Revisi 10 |
| [`REPORT_FINAL_1.3.0.md`](REPORT_FINAL_1.3.0.md) | Pemeriksaan akhir 1.3.0 dan apa yang masih terbuka |
| [`launch/RINGKASAN_REVISI_8.md`](launch/RINGKASAN_REVISI_8.md) | Ringkasan Revisi 8 untuk pemilik |
| [`launch/PROGRESS_REVISI_9.md`](launch/PROGRESS_REVISI_9.md) | Revisi 9: toko kerja DA, history Oktober, Bantuan baru (Inggris) |
| [`../CHANGELOG.md`](../CHANGELOG.md) | Riwayat perubahan per versi (v0.1.0 sampai v1.4.0) |
| [`releases/`](releases/) | Catatan rilis tiap versi, isi GitHub Release |
| [`PERINTAH.md`](PERINTAH.md) | Panduan perintah: menjalankan, menguji, memeriksa, dan menyebarkan |
| [`REPORT_VERIFIKASI_PILOT.md`](REPORT_VERIFIKASI_PILOT.md) | Verifikasi sebelum pilot: tumpukan Docker, pemindaian keamanan, hasil tes |

## Untuk pengguna

| Dokumen | Isi |
|---|---|
| [`PANDUAN_PENGGUNA.md`](PANDUAN_PENGGUNA.md) | Panduan DA (satu halaman), Manager dan SPV (satu halaman), serta Superadmin |
| [`QA_PILOT_TESTING.md`](QA_PILOT_TESTING.md) | Lembar uji penerimaan untuk penguji pilot (berkas Excel dibuat dengan `pnpm qa:sheet`) |
| [`QA_TEST_PLAN.md`](QA_TEST_PLAN.md) | Rencana uji manual terperinci |

## Untuk pengelola server

| Dokumen | Isi |
|---|---|
| [`PANDUAN_UPDATE_APLIKASI.md`](PANDUAN_UPDATE_APLIKASI.md) | **Update versi baru di server**: langkah, larangan, kembali ke versi lama, lembar centang |
| [`CATATAN_UPDATE_2026-12.md`](CATATAN_UPDATE_2026-12.md) | Semua perubahan update Desember 2026 (1.0.0 ke 1.4.0) |
| [`DEPLOY_CEPAT.md`](DEPLOY_CEPAT.md) | Jalur singkat: satu skrip pemasang, domain, VPN, keamanan |
| [`DEPLOY.md`](DEPLOY.md) | Pemasangan langkah demi langkah, cadangan, pemulihan, pembaruan, data pilot |
| [`SCALING.md`](SCALING.md) | Batas kapasitas, pembatas laju, dan apa yang berubah bila replika ditambah |
| [`TESTING.md`](TESTING.md) | Lapisan tes, pemindai keamanan, uji beban |
| [`reports/SECURITY_REPORT.md`](reports/SECURITY_REPORT.md) | Ringkasan hasil pemindaian keamanan |

## Peluncuran, operasi, dan rilis

| Dokumen | Isi |
|---|---|
| [`runbooks/LAUNCH_PRODUCTION.md`](runbooks/LAUNCH_PRODUCTION.md) | Langkah peluncuran produksi Revisi 8 (cadangan, pembaruan, impor history) |
| [`runbooks/REVISION_9_UPDATE.md`](runbooks/REVISION_9_UPDATE.md) | Pembaruan Revisi 9: migrasi 0011, toko kerja, history Oktober |
| [`runbooks/REVISION_10_UPDATE.md`](runbooks/REVISION_10_UPDATE.md) | Pembaruan server ke 1.4.0: migrasi 0012 dan 0013, KPI nominal |
| [`runbooks/DECEMBER_SALES_IMPORT.md`](runbooks/DECEMBER_SALES_IMPORT.md) | Memasukkan penjualan 1 sampai 9 Desember yang belum tercatat |
| [`runbooks/DA_ONBOARDING_DECEMBER.md`](runbooks/DA_ONBOARDING_DECEMBER.md) | Menyiapkan DA untuk mulai bekerja |
| [`runbooks/PUSH_NOTIFIKASI.md`](runbooks/PUSH_NOTIFIKASI.md) | Notifikasi push: kunci, pemeriksaan, masalah umum |
| [`launch/SKEMA_HARI_LIBUR.md`](launch/SKEMA_HARI_LIBUR.md) | Cara kerja hari libur |
| [`launch/DATA_HISTORY_TEMUAN.md`](launch/DATA_HISTORY_TEMUAN.md) | Temuan saat menyiapkan data history |
| [`RELEASING.md`](RELEASING.md) | Versi, tag, rilis, dan memasang rilis ke server |
| [`GITHUB_SETUP.md`](GITHUB_SETUP.md) | Menyiapkan repositori GitHub privat dan mendorong kode pertama kali |

## Untuk pengembang (Inggris)

| Dokumen | Isi |
|---|---|
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Bentuk sistem, lapisan, alur permintaan, aliran data |
| [`DATA_MODEL.md`](DATA_MODEL.md) | Tabel, kunci, batasan, hak akses basis data |
| [`DESIGN.md`](DESIGN.md) | Sistem desain: token, tipografi, komponen, gerak |
| [`DEPENDENCIES.md`](DEPENDENCIES.md) | Alasan tiap paket |
| [`openapi.json`](openapi.json) | Kontrak API (dibuat dengan `pnpm docs:openapi`) |
| [`PROGRESS.md`](PROGRESS.md) | Catatan per tahap pengerjaan |
| [`AUDIT_REPO.md`](AUDIT_REPO.md) | Audit repo lama yang menjadi dasar Tahap 0 |
| [`../CONTRIBUTING.md`](../CONTRIBUTING.md) | Cara berkontribusi |
| [`../SECURITY.md`](../SECURITY.md) | Pelaporan kerentanan |
| [`../CHANGELOG.md`](../CHANGELOG.md) | Riwayat perubahan |

## Berkas yang tidak ada di Git

Berkas berikut dibuat ulang dengan perintah, atau disimpan di luar repositori:

| Berkas | Cara mendapatkannya |
|---|---|
| `docs/QA_PILOT_TESTING.xlsx` | `pnpm qa:sheet` |
| `docs/contoh_laporan_guardian_*.xlsx` | `pnpm guardian:sample` |
| `docs/reports/security/*` | `pnpm security:*` (hasil mentah pemindai) |
| `docs/revisi-*/**/*.jpg` | `pnpm tools:shots` |
| Berkas Excel dan PDF milik pemilik | Disimpan oleh pemilik; tidak masuk repositori (lihat `.gitignore`) |
