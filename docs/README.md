# Indeks dokumentasi Tractivity

Dokumen dikelompokkan menurut pembacanya. Dokumen berbahasa Indonesia ditujukan bagi pemilik,
pengguna, dan pengelola server; dokumen teknis untuk pengembang berbahasa Inggris bila disebut.

## Untuk pemilik dan pengambil keputusan

| Dokumen | Isi |
|---|---|
| [`SPEC.md`](SPEC.md) | Permintaan pemilik apa adanya (versi 2) dan ringkasan tambahan Revisi 4 (Lampiran A) |
| [`DECISIONS.md`](DECISIONS.md) | Setiap keputusan yang diambil saat spesifikasi diam: apa, mengapa, cara mengubahnya (D1 sampai D136) |
| [`REPORT_MVP.md`](REPORT_MVP.md) | Yang sudah selesai, diputuskan, dibatasi, dan yang belum |
| [`REPORT_REVISI_1.md`](REPORT_REVISI_1.md) | Desain claymorphism, dialog, responsif, 2FA, ketahanan |
| [`REPORT_REVISI_2.md`](REPORT_REVISI_2.md) | Persiapan pilot: nama Tractivity, merek hijau, pelanggan, Data Traffic, kunjungan stok |
| [`REPORT_REVISI_3.md`](REPORT_REVISI_3.md) | Pilot dengan data nyata: tipografi, kontrol, `pilot:init` |
| [`REPORT_REVISI_4.md`](REPORT_REVISI_4.md) | Superadmin, scorecard, klasifikasi toko, stok realtime, shift, penyempurnaan UI dan keamanan |
| [`REPORT_REVISI_5.md`](REPORT_REVISI_5.md) | Koreksi tampilan, dua seed data, pengiriman dan pemindahan stok, kunjungan toko, ekspor baru |
| [`REPORT_REVISI_6.md`](REPORT_REVISI_6.md) | Halaman Wawasan, tren scorecard di Ringkasan, responsivitas semua peran |
| [`REPORT_REVISI_7.md`](REPORT_REVISI_7.md) | Tema terang di peramban gelap, notifikasi dorong, pemolesan |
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
| [`DEPLOY_CEPAT.md`](DEPLOY_CEPAT.md) | Jalur singkat: satu skrip pemasang, domain, VPN, keamanan |
| [`DEPLOY.md`](DEPLOY.md) | Pemasangan langkah demi langkah, cadangan, pemulihan, pembaruan, data pilot |
| [`SCALING.md`](SCALING.md) | Batas kapasitas, pembatas laju, dan apa yang berubah bila replika ditambah |
| [`TESTING.md`](TESTING.md) | Lapisan tes, pemindai keamanan, uji beban |
| [`reports/SECURITY_REPORT.md`](reports/SECURITY_REPORT.md) | Ringkasan hasil pemindaian keamanan |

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
