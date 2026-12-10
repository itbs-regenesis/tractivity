# Kebijakan keamanan

## Melaporkan kerentanan

Jangan membuka isu publik untuk kerentanan. Laporkan secara tertutup kepada administrator sistem
melalui WhatsApp di [wa.me/6285708429518](https://wa.me/6285708429518) atau melalui kanal internal
yang disepakati tim. Sertakan: apa yang ditemukan, langkah mengulanginya, dampak yang diperkirakan,
dan versi (halaman Akun menampilkannya). Jangan menyertakan data nyata atau kata sandi dalam laporan.

Laporan ditanggapi dalam satu hari kerja. Perbaikan kritis dipasang secepatnya melalui
`docker/ops/update.sh`, dan dicatat di `CHANGELOG.md` setelah semua server diperbarui.

## Versi yang didukung

| Versi | Didukung |
|---|---|
| 1.1.x (rilis terbaru di `main`) | Ya |
| 1.0.x | Tidak; perbarui ke 1.1 |
| 0.x (MVP sampai Revisi 8) | Tidak; perbarui ke rilis terbaru |

Perbaikan keamanan dirilis sebagai versi patch (misalnya `v1.0.1`), lihat [`docs/RELEASING.md`](docs/RELEASING.md).

## Ringkasan perlindungan

| Area | Perlindungan |
|---|---|
| Identitas | Kata sandi Argon2id dengan aturan panjang dan daftar kata sandi umum; kunci akun bertahap; masuk dengan sidik jari atau wajah (passkey, WebAuthn) opsional, server hanya menyimpan kunci publik, dan Superadmin dapat mencabutnya; 2FA berbasis kode dihapus di Revisi 8 (D151) |
| Sesi | Token acak, hanya hash yang disimpan; kuki `httpOnly`, `Secure`, `SameSite`; batas diam (bawaan 20 menit) dan mutlak (bawaan 12 jam) diatur Superadmin; dicabut saat kata sandi, username, atau peran berubah |
| Otorisasi | Dicek di server pada setiap rute; matriks otorisasi diuji untuk seluruh rute; Superadmin tersembunyi dari Manager |
| Masukan | Validasi Zod di setiap rute; kueri berparameter (tanpa penggabungan teks SQL); karakter pengganti `LIKE` dinetralkan; NUL ditolak; ukuran badan dibatasi |
| Unggahan | Gambar scorecard dikenali dari byte awal (JPEG, PNG, WebP), bukan dari nama atau tipe; batas 10 MB per foto; disajikan dengan `nosniff` dan CSP `sandbox`, hanya setelah masuk |
| Jaringan | CSP ketat dengan nonce per permintaan; CSRF dengan Origin dan header khusus; pembatas laju per pengguna dan per alamat; alamat klien hanya dibaca dari proxy tepercaya |
| Data | Catatan hanya-tambah (penjualan, audit, scorecard) dipaksa oleh hak akses dan pemicu basis data; peran aplikasi berhak minimal; cadangan harian |
| Rantai pasok | Versi paket dipatok; skrip pemasangan ditolak secara bawaan; rilis baru ditahan sebelum dipakai; audit paket dan pemindai (gitleaks, semgrep, trivy, ZAP, schemathesis); Dependabot mingguan |
| Build | Keluaran `.next/standalone` diperiksa setelah setiap build: gagal bila memuat `.env` lain, `secrets/`, cadangan, data history, berkas Excel atau PDF (D169); `.dockerignore` menutup berkas yang sama di folder mana pun |
| Repositori | Privat; pemindaian rahasia gitleaks di CI pada seluruh riwayat; cabang `main` dilindungi (lihat `docs/GITHUB_SETUP.md`) |
| Privasi | Tanpa GPS, kamera (selain pilih foto), kontak, pengenal perangkat, analitik, atau layanan luar; notifikasi push hanya bila pengguna mengizinkan dan tidak memuat data |

Rincian ancaman dan hasil pemindaian: [`docs/reports/SECURITY_REPORT.md`](docs/reports/SECURITY_REPORT.md) dan
[`docs/TESTING.md`](docs/TESTING.md).

## Praktik bagi pengelola server

- Simpan `.env` dan `secrets/` hanya di server; jangan dikirim lewat pesan atau surel.
- Ganti kata sandi sementara pada masuk pertama; hapus berkas daftar akun setelah dibagikan.
- Hapus data contoh (`pnpm purge:dummy`) sebelum dipakai sungguhan.
- Batasi akses SSH dan administrasi lewat VPN; perbarui paket sistem dan gambar Docker secara berkala.
- Uji pemulihan cadangan (`docker/ops/restore-test.sh`) secara berkala.
