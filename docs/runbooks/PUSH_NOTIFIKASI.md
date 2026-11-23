# Notifikasi push: ringkasan untuk pemilik

Versi lengkap (bahasa Inggris, untuk yang menjalankan server): [`PUSH_NOTIFICATIONS.md`](PUSH_NOTIFICATIONS.md).

## Mengapa belum jalan

Notifikasi butuh sepasang kunci rahasia (kunci VAPID) di server. Server yang dipasang sebelum fitur ini ada belum punya kunci itu. Sekarang
aplikasi berkata terus terang: di halaman **Akun** tertulis "Notifikasi push: belum dikonfigurasi di server (kunci VAPID belum diisi)", dan
Superadmin melihat status lengkapnya di **Sistem, Ringkasan, Notifikasi push**.

## Menyalakan (sekali saja, di server)

Jalankan di folder proyek pada server. Jangan kirim isi `.env` atau kunci privat lewat chat atau email.

1. `bash docker/ops/push-keys.sh --check` : memeriksa apakah kunci sudah ada.
2. `bash docker/ops/push-keys.sh --apply` : membuat dan menulis kunci ke `.env`.
3. `docker compose --env-file .env -f docker/compose.yml up -d app` : membuat ulang aplikasi supaya membaca `.env`.
   (Perintah `restart` saja tidak cukup.)
4. `bash docker/ops/doctor.sh` : harus berkata kunci ada dan container aplikasi memilikinya.
5. Masuk sebagai Superadmin, buka **Sistem**, lalu pastikan "Notifikasi push: aktif".

## Tiap orang mengaktifkan di perangkatnya

**Akun**, kartu **Notifikasi**, ketuk **Aktifkan di perangkat ini**, lalu **Izinkan**.

- **Android (Chrome)**: langsung bisa.
- **iPhone dan iPad**: harus iOS 16.4 atau lebih baru, dan aplikasi harus ditambahkan ke **Layar Utama** dulu (Bagikan, Tambah ke Layar
  Utama), lalu dibuka dari ikon itu. Di tab Safari biasa notifikasi tidak bisa.
- Tombol **Kirim notifikasi uji** memberi tahu alasan yang tepat bila pesan tidak sampai.

## Bila ada masalah

| Yang terlihat | Artinya | Yang dilakukan |
|---|---|---|
| "belum dikonfigurasi di server" | Kunci belum ada | Langkah 1 sampai 5 di atas |
| "kunci VAPID di server salah" | Kunci rusak atau bukan pasangan | Hapus dua barisnya di `.env`, ulangi langkah 2 dan 3 |
| Kunci sudah ada tetapi tetap "belum dikonfigurasi" | Aplikasi hanya di-restart | Jalankan langkah 3 |
| Izin ditolak | Izin notifikasi ditolak di peramban | Pengaturan situs, izinkan Notifikasi, muat ulang |
| Uji: "perangkat tidak dikenal" | Langganan kedaluwarsa (data peramban dihapus) | Aktifkan lagi di perangkat itu |
| Uji: "menolak kunci server" | Kunci server berubah sesudah perangkat berlangganan | Matikan lalu aktifkan lagi |
| Uji: "server tidak bisa menjangkau layanan push" | Server tanpa internet keluar atau DNS bermasalah | Periksa jaringan server |
| Uji berhasil tetapi tidak ada tampilan | Pengaturan perangkat (jangan ganggu, penghemat baterai) | Periksa pengaturan notifikasi perangkat |

## Yang belum diuji

Pengiriman ke perangkat sungguhan akan diuji bersama, di Android dan iPhone, pada percakapan berikutnya. Semua logika lain diuji dengan
pengirim tiruan.
