# Versi dan rilis

Untuk pemilik dan pengembang. Cara memberi nomor versi, membuat rilis, dan memasang rilis ke server.

## Nomor versi

Tractivity memakai [Semantic Versioning](https://semver.org/lang/id/): `MAJOR.MINOR.PATCH`.

| Naik | Kapan | Contoh |
|---|---|---|
| PATCH (1.0.**1**) | Perbaikan saja: bug, teks, keamanan. Tanpa migrasi yang mengubah data. | Perbaikan tampilan tabel |
| MINOR (1.**1**.0) | Fitur atau halaman baru, migrasi yang hanya menambah. Cara kerja lama tetap berlaku. | Revisi baru dari pemilik |
| MAJOR (**2**.0.0) | Perubahan yang memaksa cara kerja atau data lama berubah, atau migrasi yang tidak bisa dibalik. | Ganti model data |

Versi tertulis di `package.json` (`"version"`) dan tampil di halaman Sistem. Tag Git `vX.Y.Z` menunjuk commit di `main` yang
memuat versi itu. Riwayat:

| Tag | Isi |
|---|---|
| `v0.1.0` | MVP (tahap 0 sampai 6) |
| `v0.2.0` sampai `v0.9.0` | Revisi 1 sampai Revisi 8 (0.9.0 adalah versi peluncuran ke SPV) |
| `v1.0.0` | Revisi 9, rilis produksi pertama (berjalan di server sejak 30 November 2026) |
| `v1.1.0` | Revisi 10: kalender event, target nominal Rp, analisis per DA |
| `v1.1.1` | Koreksi tampilan kalender dan Capaian |
| `v1.2.0` | Grafik mingguan di analisis DA |
| `v1.3.0` | Impor penjualan yang belum tercatat, dan hasil pemeriksaan akhir |
| `v1.4.0` | Harga per unit dari berkas impor |

Tag `v0.x` dibuat belakangan pada commit terakhir tiap revisi; isi `package.json` di commit itu masih `0.1.0`. Mulai `v1.0.0`,
versi di `package.json` selalu sama dengan tag.

## Membuat rilis

Semua langkah di cabang `main` yang bersih (`git status` kosong).

1. **Periksa.** `pnpm verify` (Docker harus menyala). Bila tampilan berubah, juga `pnpm verify:e2e`.
2. **Riwayat perubahan.** Di `CHANGELOG.md`, pindahkan isi `## [Belum dirilis]` ke judul baru
   `## [X.Y.Z] Revisi N, tanggal`, dan kosongkan lagi bagian Belum dirilis.
3. **Catatan rilis.** Tulis `docs/releases/vX.Y.Z.md`: apa yang baru, apa yang diperbaiki, cara memasang (migrasi, langkah
   tambahan), dan hasil pemeriksaan. Teks ini menjadi isi GitHub Release.
4. **Versi.** Ubah `"version"` di `package.json` menjadi `X.Y.Z`.
5. **Commit dan tag.**

   ```bash
   git add CHANGELOG.md docs/releases/vX.Y.Z.md package.json
   git commit -m "chore(release): vX.Y.Z"
   git tag -a vX.Y.Z -m "Tractivity X.Y.Z"
   ```

6. **Dorong.** Commit dulu, lalu tag:

   ```bash
   git push origin main
   git push origin vX.Y.Z
   ```

   Alur kerja `Release` (`.github/workflows/release.yml`) membuat GitHub Release dari tag itu dengan isi
   `docs/releases/vX.Y.Z.md`. Bila gagal (misalnya berkas catatan belum ada), perbaiki, dorong ke `main`, lalu jalankan ulang
   dari tab Actions, alur Release, Run workflow, isi tag.

Tag tidak dipindah dan tidak dihapus setelah didorong. Rilis yang salah diperbaiki dengan versi PATCH berikutnya.

## Memasang rilis ke server

Ikuti [`PANDUAN_UPDATE_APLIKASI.md`](PANDUAN_UPDATE_APLIKASI.md). Ringkasannya:

Paket dibuat dari tag, sehingga hanya berkas yang ada di Git yang ikut (tanpa `.env`, data nyata, atau keluaran build).

Di komputer Windows, di folder proyek:

```powershell
git archive --format=tar.gz -o ..\tractivity-vX.Y.Z.tgz vX.Y.Z
scp ..\tractivity-vX.Y.Z.tgz NAMAUSER@IP-SERVER:~/
```

Di server:

```bash
cd ~/tractivity
alias dc='docker compose --env-file .env -f docker/compose.yml'
dc exec -T backup bash /ops/backup.sh            # cadangan dulu
tar -xzf ~/tractivity-vX.Y.Z.tgz -C ~/tractivity
bash docker/ops/update.sh
```

`update.sh` membuat cadangan sendiri, membangun image, menjalankan migrasi, lalu menyalakan ulang. Langkah tambahan sebuah
versi (misalnya skrip data) tertulis di catatan rilisnya dan, bila panjang, di `docs/runbooks/`. Setelah selesai, halaman
Sistem menampilkan versi baru.

## Perbaikan mendesak (hotfix)

Perbaiki di `main` seperti biasa (satu commit, tes lulus), lalu rilis sebagai versi PATCH berikutnya dengan langkah di atas.
Untuk perbaikan keamanan, ikuti juga `SECURITY.md`: pasang dulu di server, baru tulis rinciannya di catatan rilis.
