# Skala dan penambahan kapasitas

Ringkasnya: **tidak ada load balancer, dan tidak perlu.** Ini satu server di lokasi sendiri untuk sekitar
13 orang. Load balancer di depan satu server tidak menambah ketersediaan, karena titik gagal yang
sebenarnya adalah listrik, koneksi internet, dan server itu sendiri. Yang menutup celah itu adalah antrean
offline di tablet BA (catatan tetap tersimpan dan terkirim tepat satu kali saat sinyal kembali) dan
cadangan harian yang diuji pulihnya (`docs/DEPLOY.md`). Keputusan dan alasannya: D91 di
`docs/DECISIONS.md`.

## 1. Seberapa jauh satu proses bisa

Diukur 29 Oktober 2026 pada laptop pengembangan (aplikasi, PostgreSQL, dan k6 di mesin yang sama, jadi
angka ini lebih buruk daripada server khusus), build produksi, basis data `tractivity_load` berisi setahun
data contoh (365 hari, 3.110 hari kerja, 22.863 transaksi). Data mentah ada di `docs/reports/load/`.

| Skenario | Beban | p95 tulis penjualan | p95 layar Hari Ini | p95 dasbor | p95 ekspor 30 hari | Galat |
|---|---|---|---|---|---|---|
| Satu per satu (`probe.mjs`) | 1 permintaan | - | 33 ms (p50) | 31 sampai 48 ms (p50) | 49 ms (p50) | 0 |
| Normal | 10 BA, jeda 10 detik (sekitar 20 kali BA sungguhan), 3 dasbor | 67 ms | 45 ms | 23 ms | 375 ms | 0 |
| Puncak (5 kali) | 50 BA, 15 dasbor | 84 ms | 52 ms | 35 ms | 690 ms | 0 |
| Lonjakan (10 kali) | 100 BA, 30 dasbor, 60 detik | 393 ms | 130 ms | 94 ms | 2,3 detik | 0 |
| Rendam 30 menit | seperti Normal | 98 ms | 55 ms | 47 ms | 1,2 detik | 0 |

Ambang dari permintaan: tulis penjualan 300 ms, Hari Ini 300 ms, dasbor 800 ms, ekspor 5 detik (semua
p95). Semuanya terpenuhi pada Normal, Puncak dan Rendam. Pada Lonjakan hanya tulis penjualan yang melewati
ambang (393 ms), dengan 100 penulis sekaligus, sekitar delapan kali jumlah seluruh karyawan. Tidak ada
permintaan yang gagal pada skenario mana pun.

Sumber daya (dari `/api/health` dengan `RUNTIME_STATS=on` dan `pg_stat_activity`):

| | Memori (RSS) puncak | Heap puncak | Jeda event loop p99 | Koneksi basis data puncak |
|---|---|---|---|---|
| Normal | 282 MB | 116 MB | 24 ms | 5 |
| Puncak | 494 MB | 297 MB | 25 ms | 9 |
| Lonjakan | 495 MB | 274 MB | 64 ms | 10 (batas kolam) |
| Rendam 30 menit | 396 MB | 226 MB | 26 ms | 10 |

Rendam 30 menit: heap setelah GC kembali ke sekitar 60 MB di paruh kedua (sama dengan di awal), jadi tidak
ada kebocoran; RSS naik dari 175 MB ke sekitar 310 MB lalu mendatar. Batas kontainer `app` (640 MB, V8
dibatasi 384 MB) memberi ruang di semua skenario.

Menambah kolam koneksi dari 10 ke 20 diuji pada Lonjakan dan **memperburuk** hasilnya (p95 tulis 1,3 detik),
jadi hambatan pada beban itu adalah satu proses Node (satu inti CPU), bukan kolam. Kolam tetap 10.

## 2. Yang sudah ada untuk ketahanan

- `restart: unless-stopped` untuk semua layanan; `docker/compose.yml` membatasi sumber daya (`app`:
  640 MB, 1,5 CPU, 256 proses; `db`: 1 GB) dan memberi `stop_grace_period` (20 detik `app`, 30 detik `db`).
- `init: true` (tini sebagai PID 1) meneruskan SIGTERM. Next menutup pendengar dulu, menyelesaikan permintaan
  yang berjalan, lalu keluar (kode 143). Diuji: `node scripts/load/chaos.mjs`.
- Liveness dan readiness terpisah: `/api/health` (proses hidup, tidak menyentuh basis data) dan `/api/ready`
  (basis data menjawab dan migrasinya persis yang dibawa build ini). Basis data mati: `/api/health` tetap 200,
  `/api/ready` 503, aplikasi menjawab 503 dengan pesan Indonesia dan pulih sendiri tanpa dimulai ulang.
- Rotasi log di setiap layanan (`json-file`, 10 MB x 5).
- Pembatas laju terpusat (`src/server/http/limits.ts`) dan penguncian masuk di basis data.

## 3. Pembatas laju: di mana hitungannya disimpan

Penghitung pembatas laju ada **di memori proses `app`** (kelas `RateLimiter`). Itu benar untuk satu
proses. Penguncian masuk (`login_attempts`) sudah di basis data, jadi tetap benar untuk beberapa replika.
Bila replika ditambah, penghitung memori masing-masing berdiri sendiri dan jatah efektif dikalikan jumlah
replika (untuk batas orang itu masih jauh di atas pemakaian wajar, tetapi batas hanya longgar, tidak
hilang). Untuk batas yang tepat, pindahkan penghitung ke tabel basis data (satu baris per kunci dan jendela,
`insert ... on conflict do update set count = count + 1 returning count`).

## 4. Kapan dan bagaimana menambah replika

Tanda bahwa satu proses mulai tidak cukup (ukur dulu dengan `bash scripts/load/run.sh peak` pada data
sungguhan, jangan menebak):

- p95 tulis penjualan di atas 300 ms pada jam sibuk, atau jeda event loop p99 di atas 100 ms (aktifkan
  `RUNTIME_STATS=on` sementara dan lihat `/api/health`);
- CPU kontainer `app` terus di atas 80 persen;
- jumlah pengguna naik beberapa kali lipat (dari sekitar 13 ke ratusan).

Langkah:

1. Jalankan dua atau lebih salinan `app` (`docker compose up -d --scale app=2`, atau layanan `app2`
   dengan gambar yang sama) di belakang Caddy: `reverse_proxy app:3000 app2:3000 { health_uri /api/ready }`.
   Sesi sudah di basis data, jadi tidak perlu lengket (sticky).
2. Pindahkan penghitung pembatas laju ke basis data (bagian 3).
3. Pekerjaan anomali hanya di satu replika: `ANOMALY_JOB=off` di semua kecuali satu.
4. Jumlah koneksi: tiap replika membuka sampai 10; PostgreSQL bawaan menerima 100. Replika kali 10 harus
   di bawahnya (sisakan untuk cadangan dan migrasi).
5. Migrasi tetap satu kali jalan (`migrate`), sebelum replika mana pun mulai.
6. `TRUSTED_PROXY` tidak berubah. Dengan Caddy, `caddy` membaca entri terakhir `X-Forwarded-For`.
7. Ulangi uji beban (`k6`) dan catat angkanya di sini.

Cara pertama yang lebih murah daripada replika: dasbor yang dibuka banyak orang sekaligus bisa diberi
cache server pendek (sekitar 5 detik) untuk `/api/v1/analytics/live`. Belum dipasang karena diukur tidak
perlu: tiga dasbor yang polling tiap 15 detik membebani 20 sampai 40 ms per permintaan.

## 5. Yang BUKAN solusinya

- Load balancer di depan satu server.
- Menambah kolam koneksi basis data (diukur, tidak membantu).
- Menambah indeks: rencana kueri pada setahun data (`scripts/load/explain.sql`, hasil di
  `docs/reports/load/query-plans.md`) menunjukkan pemindaian penuh 30 ms atau kurang untuk peringkat setahun
  dan 50 ms untuk ekspor setahun. Indeks yang ada (tanggal, BA dan tanggal, outlet dan tanggal) sudah
  melayani kueri yang selektif. Tinjau lagi bila data menjadi sekitar 50 kali lebih besar.
