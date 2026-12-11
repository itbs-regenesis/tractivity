# Panduan pemasangan Tractivity (DEPLOY)

> **Mau yang paling singkat?** `docs/DEPLOY_CEPAT.md` memakai satu skrip pemasang (`docker/ops/install.sh`) untuk server
> Ubuntu, dengan domain `tractivity.regenesis.co.id` dan akses admin lewat OpenVPN. Panduan di bawah menjelaskan
> tiap langkahnya.

> **Server Anda:** Ubuntu dengan IP publik `103.168.189.123`, domain `tractivity.regenesis.co.id`. Pakai jalur **Caddy** (bagian 6): catatan DNS `A tractivity` ke
> `103.168.189.123`, buka TCP 80 dan 443, `COMPOSE_PROFILES=caddy`, `TRUSTED_PROXY=caddy`. Bagian 0 dan 5 (CGNAT dan Cloudflare Tunnel) tidak diperlukan.

Panduan ini membawa Anda dari server Ubuntu kosong sampai aplikasi bisa dibuka lewat HTTPS dari
tablet DA. Semua langkah bisa diikuti tanpa membuka berkas lain. Waktu yang dibutuhkan: sekitar
satu sampai dua jam, belum termasuk menunggu domain aktif.

Yang Anda pasang:

| Bagian | Fungsi |
|---|---|
| `db` | PostgreSQL 18, satu-satunya tempat data |
| `migrate` | Menerapkan perubahan skema basis data, lalu berhenti |
| `app` | Aplikasi web (Next.js) |
| `backup` | Mencadangkan basis data tiap hari, simpan 14 hari |
| `cloudflared` | Pintu masuk lewat Cloudflare Tunnel (utama), atau |
| `caddy` | Pintu masuk HTTPS di mesin sendiri (alternatif) |

Semua rahasia (kata sandi, kunci) hanya ada di berkas `.env` di server. Berkas itu tidak pernah
masuk repositori.

## 0. Cek dulu: apakah koneksi internet kantor memakai CGNAT?

Ini menentukan pintu masuk mana yang bisa dipakai.

1. Buka halaman admin router (biasanya `192.168.1.1`) dan catat **alamat IP WAN** (kadang disebut
   IP internet).
2. Dari komputer di jaringan yang sama, buka <https://ifconfig.me> dan catat alamat yang tampil.
3. Bandingkan:
   - **Sama**, dan bukan dari rentang `10.x.x.x`, `100.64.x.x` sampai `100.127.x.x`,
     `172.16.x.x` sampai `172.31.x.x`, `192.168.x.x`: Anda punya IP publik. Cloudflare Tunnel dan
     Caddy sama-sama bisa dipakai.
   - **Berbeda**, atau IP WAN ada di rentang di atas: penyedia internet memakai **CGNAT**. Port
     tidak bisa dibuka dari luar, dan Caddy tidak akan berfungsi. Pakai **Cloudflare Tunnel**.
4. Bila IP publik berubah-ubah (IP dinamis), Cloudflare Tunnel tetap bekerja tanpa pengaturan
   tambahan. Caddy butuh layanan DNS dinamis, jadi Tunnel lebih mudah.

Rekomendasi: pakai **Cloudflare Tunnel** (bagian 5). Alasan: tidak ada port yang dibuka di router,
tidak peduli CGNAT atau IP dinamis, sertifikat HTTPS diurus Cloudflare, dan gratis.

## 1. Siapkan server

Kebutuhan minimum: Ubuntu 22.04 atau 24.04 LTS, 2 vCPU, 4 GB RAM, disk 30 GB, koneksi internet
stabil. Server bisa berupa PC kantor yang menyala terus atau VPS.

Masuk lewat SSH, lalu:

```bash
sudo apt-get update && sudo apt-get -y upgrade
sudo timedatectl set-timezone Asia/Jakarta        # agar log mudah dibaca (data tetap disimpan UTC)
sudo apt-get install -y ufw unattended-upgrades git openssl
sudo dpkg-reconfigure -plow unattended-upgrades   # pilih Yes: pembaruan keamanan otomatis
```

Firewall: izinkan hanya SSH. Dengan Cloudflare Tunnel tidak ada port lain yang perlu dibuka.

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw enable
```

Hanya bila memakai Caddy (bagian 6): `sudo ufw allow 80,443/tcp`.

## 2. Pasang Docker

```bash
sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker "$USER"
```

Keluar dari SSH dan masuk lagi (agar grup `docker` berlaku), lalu uji:

```bash
docker run --rm hello-world
docker compose version
```

## 3. Ambil kodenya

Pilih salah satu.

**Dari git** (bila kode ada di GitHub atau server git lain):

```bash
git clone <ALAMAT-REPOSITORI> tractivity
cd tractivity
```

**Dari komputer Anda** (tanpa git), ke server:

```bash
# di komputer Anda, di folder proyek: buat arsip tanpa folder besar
tar --exclude=node_modules --exclude=.next --exclude=.git -czf tractivity.tgz .
scp tractivity.tgz USER@SERVER:~/
# di server:
mkdir tractivity && tar -xzf tractivity.tgz -C tractivity && cd tractivity
```

Semua perintah berikutnya dijalankan **dari folder `tractivity`** (akar repositori).

Supaya perintah lebih pendek, tambahkan alias sekali saja:

```bash
echo "alias dc='docker compose --env-file .env -f docker/compose.yml'" >> ~/.bashrc
source ~/.bashrc
```

Di panduan ini `dc` berarti `docker compose --env-file .env -f docker/compose.yml`.

## 4. Buat berkas `.env`

```bash
cp .env.production.example .env
chmod 600 .env          # hanya pemilik berkas yang boleh membaca
nano .env
```

Isi setiap nilai `CHANGE_ME`. Buat kata sandi acak dengan perintah ini (jalankan satu kali per nilai):

```bash
openssl rand -base64 36 | tr -d '/+=' | cut -c1-40
```

| Variabel | Isi |
|---|---|
| `COMPOSE_PROFILES` | `tunnel` (Cloudflare Tunnel) atau `caddy` |
| `APP_URL` | Alamat yang akan diketik orang, misalnya `https://uriage.contohdomain.com` (tanpa garis miring di akhir) |
| `DOMAIN` | Nama host yang sama tanpa `https://` (dipakai Caddy saja) |
| `TRUSTED_PROXY` | Pintu masuk mana yang menulis alamat pengunjung: `cloudflare` bila `COMPOSE_PROFILES=tunnel`, `caddy` bila `caddy`, `none` bila tidak ada. Lihat bagian 4.1 |
| `APP_SECRET` | 40 karakter acak. **Jangan pernah diubah setelah dipakai**. Dua faktor (2FA) sudah dihapus di Revisi 8, tetapi kunci ini tetap wajib diisi dan tetap disimpan |
| `APP_DB_PASSWORD`, `MIGRATOR_DB_PASSWORD`, `POSTGRES_PASSWORD` | Tiga kata sandi acak yang berbeda, hanya huruf dan angka |
| `TUNNEL_TOKEN` | Diisi di bagian 5 |
| `INITIAL_MANAGER_*` | Akun Manager pertama (bagian 8) |

**Simpan salinan `.env` di tempat aman di luar server** (pengelola kata sandi atau brankas
kantor). Tanpa salinan itu, pemulihan di mesin baru harus membuat ulang semua kata sandi basis data dan kunci notifikasi (semua perangkat
harus mengaktifkan notifikasi lagi).

### 4.1 Alamat pengunjung dan `TRUSTED_PROXY`

Penguncian masuk (per nama pengguna dan per alamat) dan pembatas laju memakai alamat pengunjung. Alamat itu
hanya boleh dibaca dari header yang ditulis oleh pintu masuk Anda sendiri, karena header lain bisa diisi
sembarang oleh siapa pun yang mengirim permintaan. `TRUSTED_PROXY` memilih header mana:

| Nilai | Pintu masuk | Header yang dibaca |
|---|---|---|
| `cloudflare` | Cloudflare Tunnel (`COMPOSE_PROFILES=tunnel`) | hanya `CF-Connecting-IP` (Cloudflare mengganti nilai kiriman klien) |
| `caddy` | Caddy (`COMPOSE_PROFILES=caddy`) | hanya entri **terakhir** `X-Forwarded-For` (Caddyfile bawaan menulis alamat yang dilihat Caddy; entri di kirinya tulisan klien dan diabaikan) |
| `none` | tanpa pintu masuk, atau tidak yakin | tidak ada; alamat dianggap tidak diketahui |

Salah memilih tidak merusak apa pun, hanya mengurangi ketelitian: dengan `none` (atau pilihan yang tidak
cocok dengan pintu masuk yang dipakai) kunci per alamat tidak jalan dan batas per alamat dipakai bersama
oleh semua orang, sedangkan kunci per nama pengguna (lima kali salah, 15 menit) tetap bekerja. Satu
penyerang tidak bisa mengunci semua pengguna: kunci per alamat baru aktif bila sepuluh nama pengguna
BERBEDA gagal dari alamat yang sama, jadi rekan sekantor yang salah ketik tidak saling mengunci.
Header palsu (`X-Forwarded-For` dengan banyak entri) tidak bisa melepaskan atau memindahkan kunci.
Port `3000` hanya terbuka di `127.0.0.1`; jangan membukanya ke jaringan, karena permintaan langsung ke
port itu tidak lewat pintu masuk dan tidak punya header yang bisa dipercaya.

Periksa setelah memasang: masuk dengan sandi salah beberapa kali lalu lihat log audit (`auth.login_failed`):
alamat yang tercatat harus alamat publik Anda, bukan `172.x` milik Docker.

## 5. Pintu masuk utama: Cloudflare Tunnel

Cloudflare Tunnel membuat sambungan **keluar** dari server ke Cloudflare. Tidak ada port yang
dibuka di router. Nama menu di dasbor Cloudflare kadang berubah; cari nama yang mirip bila tidak
persis sama.

### 5.1 Akun dan domain

1. Daftar akun gratis di <https://dash.cloudflare.com/sign-up>.
2. **Punya domain?** Lewati ke langkah 5.1.4. **Belum punya?** Beli satu:
   - **Cara A, beli langsung di Cloudflare:** menu *Domain Registration* lalu *Register Domains*,
     cari nama, bayar. Nameserver otomatis sudah Cloudflare, lompat ke 5.2.
   - **Cara B, beli di registrar lain** (misalnya penyedia domain Indonesia atau Namecheap). Domain
     `.com` paling mudah. Domain `.id` butuh dokumen identitas dan verifikasi, jadi lebih lama.
3. Untuk Cara B: di dasbor Cloudflare pilih *Add a domain*, masukkan nama domain, pilih paket
   **Free**. Cloudflare menampilkan **dua nameserver** (bentuknya seperti `xxx.ns.cloudflare.com`).
4. Masuk ke panel registrar, cari pengaturan *Nameserver* domain Anda, pilih *custom nameserver*,
   ganti ke dua nameserver dari Cloudflare, simpan.
5. Kembali ke Cloudflare dan klik *Check nameservers*. Status berubah menjadi **Active** dalam
   beberapa menit sampai 24 jam. Anda bisa lanjut ke 5.2 sambil menunggu.

### 5.2 Buat tunnel

1. Dasbor Cloudflare, menu **Zero Trust** (bisa juga ada di *Networking* lalu *Tunnels*). Bila
   diminta nama tim, isi bebas. Paket gratis cukup; Cloudflare kadang meminta metode pembayaran
   hanya untuk verifikasi.
2. *Networks*, *Tunnels*, **Create a tunnel**, pilih **Cloudflared**, beri nama `tractivity`, simpan.
3. Di layar *Install and run connectors* pilih tab **Docker**. Anda akan melihat perintah yang
   berisi `--token eyJ...`. **Salin hanya teks token** (mulai dari `eyJ` sampai akhir), jangan
   jalankan perintah itu.
4. Di server, buka `.env` dan isi `TUNNEL_TOKEN=` dengan token tadi.
5. Di Cloudflare klik *Next* sampai tab **Public Hostname**, lalu isi:
   - Subdomain: `uriage` (atau yang Anda mau)
   - Domain: pilih domain Anda
   - Path: kosongkan
   - Service type: **HTTP**, URL: **`app:3000`** (persis, nama layanan Docker, bukan localhost)
6. Simpan. Cloudflare membuat catatan DNS sendiri.
7. Alamat lengkapnya (misalnya `https://uriage.contohdomain.com`) harus sama dengan `APP_URL` di
   `.env`. Perbaiki bila belum.

### 5.3 Pengaturan Cloudflare yang disarankan

Di dasbor domain, menu *SSL/TLS*: mode **Full**, dan di *Edge Certificates* nyalakan **Always Use
HTTPS**. Opsional tetapi berguna: di *Security*, *WAF*, buat aturan pembatasan laju untuk alamat
`/api/v1/auth/login` (misalnya 20 permintaan per menit per alamat IP). Aplikasi sudah membatasi
percobaan masuk sendiri, aturan ini hanya lapisan tambahan.

Lanjut ke bagian 7.

## 6. Alternatif: Caddy dan Let's Encrypt (tanpa Cloudflare)

Hanya bila bagian 0 menunjukkan IP publik. Caddy meminta dan memperbarui sertifikat HTTPS sendiri.

1. Beli domain di registrar mana pun. Di pengaturan DNS-nya buat catatan **A**: nama
   `uriage` mengarah ke IP publik kantor. Bila IP berubah-ubah, pakai layanan DNS dinamis dari
   registrar.
2. Di router, teruskan (port forward) port **80** dan **443** TCP ke alamat IP server di jaringan
   kantor. Beri server alamat IP tetap di router.
3. Di server: `sudo ufw allow 80,443/tcp`.
4. Di `.env`: `COMPOSE_PROFILES=caddy`, `DOMAIN=uriage.contohdomain.com`,
   `APP_URL=https://uriage.contohdomain.com`.
5. Lanjut ke bagian 7. Caddy meminta sertifikat saat pertama kali ada yang membuka alamat itu.
   Cek `dc logs caddy` bila gagal (biasanya DNS belum menyebar atau port belum terbuka).

## 7. Jalankan pertama kali

```bash
dc up -d --build
```

Pertama kali ini memakan beberapa menit (mengunduh dan membangun). Setelah selesai:

```bash
dc ps                          # semua layanan 'running'; app 'healthy'; migrate 'exited (0)'
curl -s http://localhost:3000/api/ready
```

Jawaban yang benar: `{"status":"ready","checks":{"database":"ok","migrations":"current"}}`.
Bila tidak:

- `dc logs migrate` bila migrasi gagal (kata sandi basis data salah di `.env`?),
- `dc logs app` bila aplikasi tidak mau naik.

Bila Anda mengubah kata sandi basis data di `.env` **setelah** volume basis data pertama kali
dibuat, kata sandi di dalam PostgreSQL tidak ikut berubah. Lihat bagian 13.

Buka alamat `APP_URL` di peramban. Halaman *Masuk* harus tampil dengan gembok HTTPS.

## 8. Buat akun Manager pertama

Isi di `.env`: `INITIAL_MANAGER_USERNAME` (misalnya `budi`), `INITIAL_MANAGER_NAME`, dan bila
mau `INITIAL_MANAGER_PASSWORD` (kosong berarti dibuatkan). Lalu:

```bash
dc run --rm tools node_modules/.bin/tsx scripts/create-manager.ts
```

Perintah mencetak kata sandi sementara **satu kali**. Salin. Kosongkan lagi
`INITIAL_MANAGER_PASSWORD` di `.env` setelah akun jadi.

Masuk dengan akun itu di peramban:

1. Aplikasi meminta **ganti kata sandi** (minimal 10 karakter).
2. Setelah itu langsung masuk ke Ringkasan. Tidak ada langkah dua faktor lagi (dihapus di Revisi 8).
3. Di halaman *Akun*, tambahkan sidik jari atau wajah di perangkat yang dipakai (opsional, kata sandi tetap bisa dipakai).

Buat Manager kedua dengan perintah yang sama (username lain) atau dari halaman *Pengguna*, supaya
tidak ada satu orang yang menjadi satu-satunya pemegang akses.

Lupa kata sandi Manager? Manager lain membuka *Pengguna*, memilih akun itu, lalu *Reset kata sandi*.
Bila hanya ada satu Manager, buat Manager baru dengan perintah di atas lalu pakai akun itu.
Perangkat sidik jari hilang? Pemiliknya mencabutnya di halaman *Akun*, atau Superadmin mencabut semuanya di *Pengguna*.

## 9. Isi data nyata

Semua data di aplikasi yang baru dipasang kosong. **Jangan** menjalankan `seed:dummy` di server ini
(skrip menolak berjalan di lingkungan produksi, termasuk di dalam Docker).

### Cara cepat untuk pilot: satu perintah (`pilot:init`)

Untuk pilot, semuanya dimuat sekaligus dari berkas Excel pemilik (lembar `COVERAGE BA`), lewat pengimpor
dan layanan yang sama dengan layar, sehingga tercatat di *Log audit*: 31 SKU dan pengaturan bawaan, wilayah
dan outlet, akun DA, Manager (Ari Sulistianti) dan SPV (nama sementara "John Doe"; ganti di halaman
*Pengguna* setelah nama aslinya diketahui). Penjualan tetap kosong. Langkah 8 (membuat Manager pertama)
tidak perlu lagi, karena Manager dibuat di sini. Basis data harus **tanpa data demo**: perintah menolak
berjalan bila ada.

```bash
# 1. salin berkas Excel ke server (jangan masuk git) dan buat folder untuk kata sandi sementara
mkdir -p secrets
# 2. periksa dulu: hanya menampilkan rencana, tidak menyimpan apa pun
dc run --rm -v "$PWD/Database BA URIAGE AND STORE.xlsx:/tmp/toko.xlsx:ro" tools \
  node_modules/.bin/tsx scripts/pilot-init.ts --master /tmp/toko.xlsx
# 3. simpan; kata sandi sementara tampil sekali dan ditulis ke secrets/akun-pilot.csv
dc run --rm -v "$PWD/Database BA URIAGE AND STORE.xlsx:/tmp/toko.xlsx:ro" -v "$PWD/secrets:/tmp/secrets" tools \
  node_modules/.bin/tsx scripts/pilot-init.ts --master /tmp/toko.xlsx --apply --credentials-out /tmp/secrets/akun-pilot.csv
```

Pilihan: `--manager "Nama"` dan `--spv "Nama"` mengganti nama bawaan. Perintah aman diulang: yang sudah ada
dibiarkan, hanya akun baru yang mendapat kata sandi sementara. Bagikan kata sandi ke tiap orang, lalu **hapus
`secrets/akun-pilot.csv` dan berkas Excel dari server**. Saat masuk pertama, tiap orang mengganti kata sandi;
Manager dan SPV lalu masuk ke dashboard (tanpa dua faktor). Di mesin pengembang: `pnpm db:reset` lalu
`pnpm pilot:init -- --master "Database BA URIAGE AND STORE.xlsx" --apply --credentials-out secrets/akun-pilot.csv`.

KPI dan target **tidak** diisi oleh perintah ini: itu keputusan Manager (langkah 6 di bawah). Sampai ada,
halaman Capaian kosong dan Ringkasan menampilkan panel *Langkah awal* yang mengingatkannya.

### Langkah demi langkah lewat layar (alternatif)

Masuk sebagai Manager, lalu berurutan:

1. **Pengaturan**: periksa ambang warna, batas input dan jam wajar. Nilai bawaan sudah masuk akal.
2. **Data master, Produk**: muat 31 SKU Uriage. Pilih salah satu:
   - lewat layar: *Impor CSV*, pilih berkas `data/uriage_products_seed.csv` dari kode,
   - atau lewat perintah: `dc run --rm tools node_modules/.bin/tsx scripts/db-seed.ts`.

   Kolom CSV: `range,name,channel,rrp_idr` (wajib), `barcode_ean,serial_unique,is_active,sort_order`
   (opsional). Impor berulang aman: sel kosong tidak menghapus data.
3. **Daftar toko dan DA dari berkas Excel** (bila Anda punya berkas "List toko" dengan lembar
   `COVERAGE BA`): salin berkasnya ke server, lalu jalankan pemeriksaan dan penyimpanan. Wilayah,
   outlet dan akun DA terbuat sekaligus, kata sandi sementara tampil sekali:

   ```bash
   dc run --rm -v "$PWD/LIST-TOKO.xlsx:/tmp/toko.xlsx:ro" tools node_modules/.bin/tsx scripts/import-master.ts /tmp/toko.xlsx
   dc run --rm -v "$PWD/LIST-TOKO.xlsx:/tmp/toko.xlsx:ro" tools node_modules/.bin/tsx scripts/import-master.ts /tmp/toko.xlsx --apply
   ```

   Hapus berkas Excel dari server setelah selesai bila berisi data yang tidak perlu disimpan di sana.
   Aturannya ada di `docs/DECISIONS.md` D68. Atau lakukan tiga langkah berikut lewat layar.
3b. **Data master, Wilayah**: tambah satu per satu, atau impor CSV dengan kolom `name`.
4. **Data master, Outlet**: impor CSV dengan kolom `region,name,city` (wajib) dan
   `opens_at,closes_at,is_active` (opsional, jam `HH:MM`). Nama wilayah harus sudah ada.
5. **Pengguna**: impor DA dari CSV dengan kolom `username,full_name,region` (wajib) dan
   `email,phone`. Aplikasi menampilkan **kata sandi sementara tiap DA satu kali**. Catat atau cetak
   dan bagikan langsung ke tiap DA. Setiap DA wajib mengganti kata sandi saat masuk pertama kali.
   Tambahkan SPV dan Manager dari tombol *Akun baru* (hanya Manager yang boleh).
6. **KPI dan target**: buat KPI, lalu target (bisa untuk semua DA, satu wilayah, satu outlet, atau
   satu DA). Lihat `docs/PANDUAN_PENGGUNA.md`.
7. **Hari libur**: tandai libur nasional dan cuti DA agar target proporsional adil.

Setiap tahap bisa diperiksa dulu ("Periksa") sebelum disimpan, dan semua perubahan masuk *Log audit*.

## 10. Cadangan dan pemulihan

### Cadangan otomatis

Layanan `backup` membuat satu berkas `tractivity_TAHUNBULANTANGGAL_JAMMENITDETIK.dump` setiap hari
pukul 02.00 WIB (ubah dengan `BACKUP_HOUR`) di folder `backups/` pada server, dan menghapus berkas
yang lebih tua dari 14 hari (`BACKUP_KEEP_DAYS`). Berkas hanya disimpan bila bisa dibaca kembali,
dan berkas lama hanya dihapus setelah cadangan baru berhasil.

Cadangan manual kapan saja:

```bash
dc exec backup /ops/backup.sh
ls -lh backups/
```

**Salin cadangan keluar dari server.** Cadangan di mesin yang sama tidak menolong bila disk atau
mesinnya rusak. Contoh sederhana, dari komputer lain tiap hari:

```bash
rsync -av USER@SERVER:~/tractivity/backups/ ~/cadangan-uriage/
```

Atau sinkronkan ke penyimpanan awan dengan `rclone`. Berkas cadangan berisi data penjualan: simpan
di tempat yang aman.

### Uji pemulihan (wajib dilakukan sekali sekarang, lalu tiap beberapa bulan)

Cadangan yang belum pernah diuji belum bisa dipercaya. Uji ini **tidak menyentuh data asli**:
cadangan dipulihkan ke basis data percobaan, jumlah baris dihitung, lalu basis data percobaan
dihapus.

```bash
dc exec backup /ops/backup.sh                     # pastikan ada cadangan
bash docker/ops/restore-test.sh backups/tractivity_20261027_020000.dump   # ganti nama berkasnya
```

Hasil yang benar: tabel jumlah baris (`users`, `shifts`, `sales`, `sale_items`, `audit_log`) lalu
`Restore test passed`. Bandingkan angkanya dengan yang Anda harapkan. Catat tanggal ujinya.

### Memulihkan data asli (darurat)

Hanya bila data rusak atau mesin diganti. **Perintah ini mengganti seluruh basis data.**

```bash
bash docker/ops/restore.sh backups/tractivity_20261027_020000.dump
```

Skrip meminta Anda mengetik `RESTORE`, menghentikan aplikasi, membuat basis data baru, memulihkan
isinya, menerapkan migrasi yang lebih baru bila ada, dan menyalakan aplikasi lagi. Data sesudah
waktu cadangan tidak ikut: DA dapat mengirim ulang catatan yang masih ada di tablet mereka
(antrean offline), dan Manager menambah yang terlewat dari layar *Penjualan*.

Pindah ke mesin baru: ulangi bagian 1 sampai 5 (pakai `.env` yang sama persis), jalankan
`dc up -d db`, salin berkas cadangan ke folder `backups/`, lalu `restore.sh`.

## 11. Memperbarui aplikasi

Panduan lengkap dan terbaru (cadangan, paket, pemeriksaan, kembali ke versi lama): [`PANDUAN_UPDATE_APLIKASI.md`](PANDUAN_UPDATE_APLIKASI.md).

```bash
bash docker/ops/update.sh --pull        # tanpa --pull bila kode sudah Anda salin sendiri
```

Skrip melakukan, berurutan: cadangan, membangun gambar baru, **migrasi**, mulai ulang, lalu menunggu
aplikasi *ready*. Bila migrasi gagal, aplikasi lama tetap berjalan dan cadangan dari langkah 1 siap
dipakai. Lakukan di luar jam kerja DA (biasanya cukup beberapa menit).

### 11a. Naik ke Revisi 4 di server pilot yang sudah berisi data

Revisi 4 menambah satu migrasi (`0005_store_scorecard_superadmin`) yang dijalankan otomatis oleh `update.sh`. Sesudahnya,
jalankan di server (dari folder proyek, memakai kontainer `tools`; `dc` adalah alias `docker compose ... -f docker/compose.yml`
seperti di bagian 9):

```bash
# 1. periksa dulu rencananya (tidak mengubah apa pun)
dc run --rm tools node_modules/.bin/tsx scripts/pilot-update.ts

# 2. terapkan: ganti nama SPV placeholder, tambah BA Sekti, Manager Dominico Adityo, Superadmin dan akun uji
dc run --rm tools node_modules/.bin/tsx scripts/pilot-update.ts --apply --credentials-out secrets/akun-revisi-4.csv
#    atau naikkan akun yang sudah ada menjadi Superadmin alih-alih membuat akun baru:
#    ... pilot-update.ts --apply --no-superadmin --promote NAMA.PENGGUNA

# 3. (opsional, hanya untuk pilot dan QA) data contoh untuk Stok realtime, Scorecard dan Aktivitas
dc run --rm tools node_modules/.bin/tsx scripts/seed-qa.ts
```

Kata sandi sementara dicetak sekali dan ditulis ke `secrets/` (bagikan, lalu hapus berkas itu). Akun uji (`ba.admin`, `spv.admin`, `manager.admin`), wilayah `UJI SISTEM`, tiga toko
uji, dan semua data contoh QA bertanda *data contoh*: **sebelum dipakai sungguhan**, periksa dengan
`dc run --rm tools node_modules/.bin/tsx scripts/purge-dummy.ts --dry-run`, lalu jalankan tanpa `--dry-run`. Penghapusan
memakai peran pemilik skema (peran aplikasi sengaja tidak boleh menghapus) dan tidak menyentuh data nyata.

**Dua seed data (Revisi 5, D137).** Untuk pilot dan QA, satu perintah: `... tsx scripts/seed-pilot.ts --apply
--credentials-out secrets/akun-pilot-qa.csv` (menjalankan `pilot-update` lalu `seed-qa`; tanpa `--apply` hanya menampilkan
rencana). Untuk naik ke produksi: `... tsx scripts/seed-production.ts` (rencana), lalu `... seed-production.ts --apply`:
menghapus semua data contoh, memastikan data dasar, dan memeriksa ada Manager dan Superadmin aktif. Revisi 5 menambah migrasi
`0006` (pengiriman dan pemindahan stok, tag kompetitor) yang dijalankan otomatis oleh `update.sh`, dan memasang folder
`backups` ke aplikasi sebagai baca-saja agar Superadmin dapat mengunduh cadangan.

Penyebaran Revisi 4 dan 5 belum diuji di server Ubuntu sungguhan; langkah di atas diuji pada basis data pengembangan dan tes.

### 11b. Notifikasi (Revisi 7, D147)

Notifikasi memakai Web Push: peramban pengguna memberi alamat di layanan dorong milik pembuat peramban (Google untuk Chrome, Mozilla,
Apple), dan server mengirim pesan terenkripsi ke sana. Server Anda **perlu akses keluar ke internet** untuk mengirim, tetapi tidak
perlu alamat publik tambahan. Tanpa internet keluar, aplikasi tetap berjalan; hanya notifikasinya yang tidak tiba.

1. Pemasangan baru lewat `install.sh` sudah membuat pasangan kunci (VAPID) di `.env`.
2. Instalasi lama (kemungkinan besar penyebab "notifikasi tidak jalan"): `bash docker/ops/push-keys.sh --check`, lalu
   `bash docker/ops/push-keys.sh --apply`, lalu `docker compose --env-file .env -f docker/compose.yml up -d app` (bukan `restart`).
   `bash docker/ops/doctor.sh` menampilkan apakah kunci ada, bentuknya benar, dan sudah dibaca container. Superadmin melihat statusnya di
   **Sistem**. Panduan lengkap: `docs/runbooks/PUSH_NOTIFICATIONS.md` dan `docs/runbooks/PUSH_NOTIFIKASI.md`.
3. Tiap pengguna mengaktifkannya sendiri di **Akun, Notifikasi** (atau lewat ajakan di layar awal). Tanpa kunci, kartu itu berkata
   notifikasi belum disiapkan.
4. Jangan mengganti kunci tanpa alasan: semua perangkat harus berlangganan lagi (ajakan muncul sekali lagi).
5. Yang dikirim: DA, pengingat mulai kerja 10 menit sebelum shift dan pengingat tutup hari; SPV dan Manager, DA belum mulai kerja,
   temuan baru (Perlu dilihat), dan scorecard di bawah 50 persen. Data contoh hanya memicu notifikasi ke akun contoh.
6. Di iPhone dan iPad, notifikasi hanya bekerja setelah aplikasi ditambahkan ke Layar Utama (iOS 16.4 atau lebih baru).
7. `NOTIFY_JOB=off` di `.env` mematikan pengecekan tiap menit (tetap bisa dikirim lewat tombol uji).

## 12. Pemantauan dan log

```bash
dc ps                              # status semua layanan
dc logs -f app                     # log aplikasi (JSON terstruktur), Ctrl+C untuk keluar
dc logs --since 1h app | grep '"level":50'    # hanya error satu jam terakhir
df -h /                            # sisa disk (cadangan dan basis data tumbuh)
```

- `http://localhost:3000/api/health`: aplikasi hidup. `/api/ready`: aplikasi dan basis data siap
  dan skemanya sesuai versi kode. Docker memeriksa `/api/ready` otomatis (kolom `healthy`).
- Log tiap kontainer dibatasi 5 berkas kali 10 MB, jadi tidak memenuhi disk.
- Layanan dengan `restart: unless-stopped` menyala sendiri setelah server restart.
- Periksa `dc ps` dan sisa disk sekali seminggu. Periksa halaman *Perlu dilihat* di aplikasi sebagai
  bagian dari rutinitas Manager.

## 13. Keamanan: ringkasan dan perawatan

- Hanya SSH yang terbuka (dengan Tunnel). Gunakan kunci SSH, matikan login kata sandi bila bisa.
- `.env` hanya bisa dibaca pemiliknya (`chmod 600`). Jangan kirim lewat obrolan atau surel.
- Aplikasi memakai dua peran basis data: `tractivity_app` (tanpa hak mengubah skema, tanpa hak
  mengubah atau menghapus riwayat) dan `tractivity_migrator` (hanya untuk migrasi dan cadangan).
- Masuk dengan kata sandi, atau dengan sidik jari atau wajah (passkey) yang didaftarkan sendiri. Dua faktor dengan aplikasi autentikator
  sudah dihapus. Kata sandi minimal 10 karakter, akun terkunci sementara setelah lima kali salah.
- **Batas sesi** (Superadmin, Pengaturan): sesi berakhir setelah tidak dipakai sekian menit (bawaan 20, 5 sampai 60) dan paling lama sekian jam
  setelah masuk (bawaan 12, 1 sampai 72). Layar memberi peringatan dua menit sebelumnya. Pemantauan otomatis di latar tidak memperpanjang sesi.
- **Sidik jari atau wajah (passkey)**: tiap orang mendaftarkan perangkatnya di halaman Akun. Server hanya menyimpan kunci publik. Alamat
  `APP_URL` harus `https://` dan sama dengan alamat yang dibuka di peramban, kalau tidak pendaftaran ditolak. Mengganti kata sandi lewat reset
  oleh Manager mencabut semua passkey akun itu; Superadmin juga bisa mencabut semuanya di Pengguna. Passkey ikut akun, bukan username, jadi tetap
  berlaku setelah Superadmin mengubah username.
- **Pembatas laju**: 900 permintaan per menit per alamat, 60 per menit dari satu alamat tanpa sesi,
  120 perubahan per menit per pengguna, 8 unduhan, 120 kueri dasbor dan 6 unggahan Guardian per menit per
  pengguna. Penghitungnya di memori proses `app` (lihat `docs/SCALING.md`). Orang yang kena batas melihat
  pemberitahuan dengan hitung mundur dan tombolnya nonaktif sementara; catatan DA yang belum terkirim
  tidak hilang.
- **Mengganti kata sandi basis data**: ubah di `.env`, lalu di dalam PostgreSQL:

  ```bash
  dc exec db psql -U postgres -c "ALTER ROLE tractivity_app PASSWORD 'KATA-SANDI-BARU'"
  dc exec db psql -U postgres -c "ALTER ROLE tractivity_migrator PASSWORD 'KATA-SANDI-BARU'"
  dc up -d
  ```

  (Gunakan kata sandi baru yang sama dengan yang Anda tulis di `.env`.)
- **Jangan ubah `APP_SECRET`.** Dua faktor sudah dihapus, tetapi kunci ini tetap bagian dari konfigurasi; mengubahnya tanpa alasan
  hanya menambah risiko.
- Perbarui sistem: `sudo apt-get update && sudo apt-get upgrade` tiap bulan, dan `bash docker/ops/update.sh`
  bila ada versi aplikasi baru (gambar PostgreSQL juga ikut diperbarui saat `docker compose pull`).

### 13.1 Uji beban dan ketahanan

Sebelum pilot dan tiap ada perubahan besar, jalankan uji beban di mesin pengembang atau mesin cadangan, TIDAK
di server sungguhan: `docs/TESTING.md` bagian 4 dan `docs/SCALING.md` bagian 1 menunjukkan hasil terakhir
dan cara membacanya. Angka patokan untuk skala ini (sekitar 13 orang): tulis penjualan p95 di bawah 100 ms,
dasbor di bawah 50 ms, ekspor setahun di bawah 2 detik, memori `app` sekitar 300 MB dari batas 640 MB.

## 14. Masalah yang sering terjadi

| Gejala | Penyebab dan jalan keluar |
|---|---|
| Alamat domain menampilkan galat 502 atau 1033 | Tunnel belum terhubung. `dc logs cloudflared`. Cek token di `.env` dan bahwa layanan `app` berjalan. Di Cloudflare, *Public Hostname* harus `http://app:3000` |
| Tunnel *Healthy* tetapi halaman 502 | Aplikasi belum siap: `dc ps`, `curl localhost:3000/api/ready`, `dc logs app` |
| `/api/ready` menjawab `not_ready` dengan `migrations: pending` | Migrasi belum jalan: `dc run --rm migrate` lalu `dc up -d` |
| Masuk berhasil tetapi permintaan ditolak (`CSRF_REJECTED`) | `APP_URL` di `.env` tidak sama persis dengan alamat yang diketik di peramban (cek `https`, huruf, tanpa garis miring di akhir). Ubah, lalu `dc up -d` |
| DA tidak bisa masuk, "Terlalu banyak percobaan" | Tunggu 15 menit, atau Manager *Reset kata sandi* di halaman *Pengguna* |
| Layar putih setelah pembaruan | Peramban memakai berkas lama. Tutup aplikasi sepenuhnya dan buka lagi, atau hapus data situs |
| Aplikasi lambat atau error setelah beberapa minggu | `df -h /` (disk penuh?), `dc logs --tail 100 app`, `docker stats` |
| `dc` tidak dikenal | Jalankan `source ~/.bashrc`, atau tulis perintah lengkapnya |
| Caddy tidak mendapat sertifikat | DNS belum mengarah ke IP kantor, port 80 atau 443 belum diteruskan, atau CGNAT (kembali ke bagian 0) |

## 15. Perintah ringkas

```bash
dc up -d --build                               # nyalakan atau terapkan perubahan
dc down                                        # matikan (data aman di volume)
dc ps                                          # status
dc logs -f app                                 # log aplikasi
dc exec backup /ops/backup.sh                  # cadangan sekarang
bash docker/ops/restore-test.sh backups/FILE   # uji pemulihan (aman)
bash docker/ops/restore.sh backups/FILE        # pulihkan (mengganti data!)
bash docker/ops/update.sh --pull               # perbarui aplikasi dengan aman
dc run --rm tools node_modules/.bin/tsx scripts/create-manager.ts       # Manager baru
dc run --rm tools node_modules/.bin/tsx scripts/launch-accounts.ts          # akun peluncuran (rencana)
```

`dc down -v` **menghapus volume basis data**. Jangan pernah dijalankan di server yang sudah berisi
data nyata.
