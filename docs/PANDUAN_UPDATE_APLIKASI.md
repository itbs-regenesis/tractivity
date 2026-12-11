# Panduan update aplikasi Tractivity di server

Untuk pemilik atau admin yang memasang versi baru di server produksi. Perintah **PowerShell** dijalankan di laptop (folder proyek),
perintah **bash** di server. `NAMAUSER@IP-SERVER` diganti dengan akun dan alamat server Anda. Bila Docker di server menolak karena
hak akses, awali perintahnya dengan `sudo`.

Aturan utama: **berhenti di langkah pertama yang hasilnya tidak sesuai "Hasil yang benar".** Jangan lanjut sambil berharap.

## 1. Alur singkat

| Urutan | Di mana | Apa |
|---|---|---|
| 1 | Laptop | Periksa isi versi baru |
| 2 | Server | Cadangan, uji pemulihan, salin keluar, simpan versi lama |
| 3 | Laptop | Buat paket dari tag dan kirim |
| 4 | Server | Pasang dengan `update.sh` |
| 5 | Server, aplikasi, tablet | Periksa hasilnya |
| 6 | Terpisah | Impor data, hanya bila versi itu memintanya |

Update **tidak** membawa data dari laptop. Paket hanya berisi berkas yang ada di Git, jadi `.env`, cadangan, data uji coba, dan
berkas Excel tidak ikut. Update juga **tidak membuat akun**.

## 2. Yang tidak boleh dilakukan

| Jangan | Akibatnya |
|---|---|
| `docker compose down -v`, `docker volume rm`, atau `docker system prune --volumes` | **Basis data terhapus** |
| Mengubah atau menghapus data langsung lewat `psql` | Riwayat dan audit rusak. Koreksi lewat aplikasi |
| Menjalankan `seed:*`, `pilot:*`, `launch:accounts`, `create-manager`, atau `purge-dummy` saat update | Akun atau data berubah. Hanya atas perintah pemilik |
| Memulihkan cadangan tanpa alasan | Semua catatan sesudah waktu cadangan hilang |
| `update.sh --pull` | Server ini menerima paket, bukan menarik dari GitHub |
| Menaruh `.env`, cadangan, atau data penjualan di folder proyek atau GitHub | Rahasia dan data bocor |
| Memindah atau menghapus tag yang sudah didorong | Rilis tidak bisa dilacak. Buat versi baru |

## 3. Sebelum update (laptop)

Pastikan versinya sudah dirilis menurut [`RELEASING.md`](RELEASING.md), lalu isi nomor versi di server sekarang (`$lama`, terlihat
di halaman Sistem) dan versi yang akan dipasang (`$baru`):

```powershell
$lama = "v1.4.0"
$baru = "v1.5.0"
git status --short                                                   # harus kosong
git diff --name-only $lama $baru -- drizzle                          # migrasi (perubahan struktur database)
git diff --name-only --diff-filter=D --no-renames $lama $baru        # berkas yang dihapus
```

1. Baca `docs/releases/$baru.md` dan, bila ada, runbook di `docs/runbooks/`. Ikuti langkah tambahannya.
2. Catat daftar **berkas yang dihapus**. Bila kosong, tidak ada yang perlu dilakukan. Bila ada, hapus di server pada langkah 6.2.
3. Pilih waktu di luar jam kerja DA.
4. Minta DA membuka aplikasi saat online, supaya catatan yang masih tersimpan di tablet terkirim.

## 4. Cadangan (server)

```bash
cd ~/tractivity
alias dc='docker compose --env-file .env -f docker/compose.yml'
dc exec -T backup bash /ops/backup.sh
ls -t backups/*.dump | head -1                  # catat nama berkas ini
bash docker/ops/restore-test.sh backups/tractivity_YYYYMMDD_HHMMSS.dump
```

Hasil yang benar: `backup ok`, lalu `Restore test passed`. Uji ini tidak menyentuh data asli.

Salin cadangan itu **keluar dari server** (PowerShell, ke folder di luar proyek):

```powershell
scp NAMAUSER@IP-SERVER:~/tractivity/backups/tractivity_YYYYMMDD_HHMMSS.dump $HOME\Documents\
```

Lalu simpan aplikasi versi lama di server, supaya bisa kembali tanpa membangun ulang:

```bash
docker tag tractivity:latest tractivity:sebelum
docker tag tractivity-tools:latest tractivity-tools:sebelum
```

## 5. Kirim paket (laptop)

```powershell
git archive --format=tar.gz -o "..\tractivity-$baru.tgz" $baru
scp "..\tractivity-$baru.tgz" NAMAUSER@IP-SERVER:~/
```

## 6. Pasang (server)

1. Ekstrak paket (ganti `v1.5.0` dengan versi baru):

   ```bash
   tar -xzf ~/tractivity-v1.5.0.tgz -C ~/tractivity
   cd ~/tractivity
   ```

2. Hanya bila daftar berkas yang dihapus di bagian 3 tidak kosong: ekstrak tidak menghapus berkas lama, jadi hapus satu per satu
   berkas **yang ada di daftar itu saja**:

   ```bash
   rm "path/dari/daftar"
   ```

3. Pasang:

   ```bash
   bash docker/ops/update.sh
   ```

`update.sh` membuat cadangan, membangun aplikasi, menjalankan migrasi, menyalakan ulang, dan menunggu sampai siap. Hasil yang benar:
`check-standalone: no real data or secrets in the build output`, lalu `Updated. The app is ready.`

## 7. Periksa hasilnya

```bash
bash docker/ops/doctor.sh       # hanya membaca; tidak boleh ada FAIL
```

- Halaman **Sistem** (Superadmin) menampilkan versi baru.
- Masuk sebagai Manager: Ringkasan, Penjualan, dan Capaian terbuka, dan angka hari-hari lama sama seperti sebelumnya.
- Fitur yang disebut di catatan rilis bisa dibuka.
- Di tiap tablet DA: tutup aplikasi sepenuhnya, lalu buka lagi saat ada internet.

## 8. Impor data (bila ada)

Impor terpisah dari update dan hanya dijalankan bila Anda memang ingin memasukkan data. Contoh lengkap:
[`runbooks/DECEMBER_SALES_IMPORT.md`](runbooks/DECEMBER_SALES_IMPORT.md).

1. Kirim berkas data ke folder terpisah di server, di luar `~/tractivity`.
2. Jalankan **mode cek** (tanpa `--apply`). Baca jumlahnya, nama yang tidak ditemukan, dan hari yang dibiarkan.
3. Cadangkan, salin keluar, baru jalankan dengan `--apply --backup-done`.
4. Jalankan cek sekali lagi: harus menunjukkan 0 yang akan dibuat.
5. Hapus berkas data dari server.

## 9. Kalau gagal

| Gagal di | Keadaan | Tindakan |
|---|---|---|
| Membangun (`2/5`) | Aplikasi lama tetap berjalan | Simpan pesan galatnya. Tidak ada yang perlu dipulihkan |
| Migrasi (`3/5`) | Aplikasi lama tetap berjalan | Kembalikan tag versi lama (dua perintah `docker tag` di bawah), jangan jalankan `up`, minta perbaikan |
| Aplikasi tidak siap (`5/5`) | Aplikasi baru bermasalah | Lihat `dc logs app`. Bila tidak bisa diperbaiki segera, kembali ke versi lama |
| Hanya tampilan atau satu fitur yang keliru | Data aman | **Jangan pulihkan.** Perbaiki dengan rilis PATCH berikutnya |

**Kembali ke versi lama** (mengganti basis data dengan cadangan; catatan sesudah cadangan itu hilang):

```bash
cd ~/tractivity
docker tag tractivity:sebelum tractivity:latest
docker tag tractivity-tools:sebelum tractivity-tools:latest
bash docker/ops/restore.sh backups/tractivity_YYYYMMDD_HHMMSS.dump     # ketik RESTORE bila diminta
```

Urutannya penting: versi lama dikembalikan **dulu**, baru dipulihkan. `restore.sh` menjalankan migrasi milik versi yang sedang
terpasang, jadi bila dibalik, migrasi baru dipasang lagi. Jangan jalankan `update.sh` sampai versi perbaikannya siap.

Cara kembali ini disusun dari isi skrip server dan **belum pernah dicoba di server Anda**.

## 10. Perawatan rutin

| Kapan | Apa |
|---|---|
| Tiap minggu | Salin cadangan terbaru keluar server. Jalankan `bash docker/ops/doctor.sh` |
| Tiap bulan | `restore-test.sh` pada cadangan terbaru. Cek sisa ruang disk |
| Sekali, dan tiap `.env` berubah | Simpan salinan `.env` di tempat aman di luar server |
| Setelah mengubah `.env` | `up -d`, bukan `restart` (restart tidak membaca ulang `.env`) |

Cadangan otomatis dibuat tiap pukul 02.00 WIB dan disimpan 14 hari, tetapi hanya di server itu sendiri.

## 11. Lembar centang

Salin untuk tiap update:

- [ ] Catatan rilis dibaca; versi lama `____`, versi baru `____`
- [ ] Daftar migrasi dan berkas terhapus diperiksa
- [ ] DA sudah membuka aplikasi saat online
- [ ] Cadangan dibuat, uji pemulihan lulus, salinan ada di luar server (nama berkas: `______________`)
- [ ] Tag `:sebelum` dibuat
- [ ] `update.sh` selesai dengan `Updated. The app is ready.`
- [ ] `doctor.sh` tanpa FAIL, versi baru tampil di halaman Sistem
- [ ] Ringkasan, Penjualan, Capaian dicek; tablet DA dibuka ulang
- [ ] Impor data (bila ada) dicek ulang menunjukkan 0
- [ ] Commit dan tag sudah didorong ke GitHub ([`RELEASING.md`](RELEASING.md); dorong paling banyak tiga tag sekaligus)
