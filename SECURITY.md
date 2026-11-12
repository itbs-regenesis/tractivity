# Kebijakan keamanan

## Melaporkan kerentanan

Jangan membuka isu publik untuk kerentanan. Laporkan secara tertutup kepada administrator sistem
melalui WhatsApp di [wa.me/6285708429518](https://wa.me/6285708429518) atau melalui kanal internal
yang disepakati tim. Sertakan: apa yang ditemukan, langkah mengulanginya, dampak yang diperkirakan,
dan versi (halaman Akun menampilkannya). Jangan menyertakan data nyata atau kata sandi dalam laporan.

Laporan ditanggapi dalam satu hari kerja. Perbaikan kritis dipasang secepatnya melalui
`docker/ops/update.sh`, dan dicatat di `CHANGELOG.md` setelah semua server diperbarui.

## Versi yang didukung

Hanya revisi terbaru di cabang `main` yang menerima perbaikan keamanan.

## Ringkasan perlindungan

| Area | Perlindungan |
|---|---|
| Identitas | Kata sandi Argon2id; kunci akun bertahap; 2FA wajib untuk Manager, SPV, dan Superadmin; perangkat tepercaya dapat dicabut |
| Sesi | Token acak, hanya hash yang disimpan; kuki `httpOnly`, `Secure`, `SameSite`; batas waktu diam dan mutlak; dicabut saat kata sandi atau peran berubah |
| Otorisasi | Dicek di server pada setiap rute; matriks otorisasi diuji untuk seluruh rute; Superadmin tersembunyi dari Manager |
| Masukan | Validasi Zod di setiap rute; kueri berparameter (tanpa penggabungan teks SQL); karakter pengganti `LIKE` dinetralkan; NUL ditolak; ukuran badan dibatasi |
| Unggahan | Gambar scorecard dikenali dari byte awal (JPEG, PNG, WebP), bukan dari nama atau tipe; batas 10 MB per foto; disajikan dengan `nosniff` dan CSP `sandbox`, hanya setelah masuk |
| Jaringan | CSP ketat dengan nonce per permintaan; CSRF dengan Origin dan header khusus; pembatas laju per pengguna dan per alamat; alamat klien hanya dibaca dari proxy tepercaya |
| Data | Catatan hanya-tambah (penjualan, audit, scorecard) dipaksa oleh hak akses dan pemicu basis data; peran aplikasi berhak minimal; cadangan harian |
| Rantai pasok | Versi paket dipatok; skrip pemasangan ditolak secara bawaan; rilis baru ditahan sebelum dipakai; audit paket dan pemindai (gitleaks, semgrep, trivy, ZAP, schemathesis) |
| Privasi | Tanpa GPS, kamera (selain pilih foto), kontak, pengenal perangkat, analitik, atau layanan luar |

Rincian ancaman dan hasil pemindaian: [`docs/reports/SECURITY_REPORT.md`](docs/reports/SECURITY_REPORT.md) dan
[`docs/TESTING.md`](docs/TESTING.md).

## Praktik bagi pengelola server

- Simpan `.env` dan `secrets/` hanya di server; jangan dikirim lewat pesan atau surel.
- Ganti kata sandi sementara pada masuk pertama; hapus berkas daftar akun setelah dibagikan.
- Hapus data contoh (`pnpm purge:dummy`) sebelum dipakai sungguhan.
- Batasi akses SSH dan administrasi lewat VPN; perbarui paket sistem dan gambar Docker secara berkala.
- Uji pemulihan cadangan (`docker/ops/restore-test.sh`) secara berkala.
