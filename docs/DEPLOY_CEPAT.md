# Pasang Tractivity di server sendiri: jalur cepat

Untuk: server on premise Anda, diakses lewat OpenVPN, dan alamat **https://tractivity.regenesis.co.id** yang bisa
dibuka dari tablet DA dan laptop Manager di mana saja. Panduan lengkap dan alasan di balik tiap langkah ada di
`docs/DEPLOY.md`; yang ini hanya jalannya, dengan satu skrip pemasang (`docker/ops/install.sh`) dan satu skrip
pemeriksa (`docker/ops/doctor.sh`).

> Skrip ini ditulis dan diperiksa sintaksnya, tetapi **belum pernah dijalankan di server Ubuntu sungguhan** (mesin
> pengembangan memakai Windows). Jalankan sekali sebelum hari pilot, bukan pada pagi harinya.

## 1. Gambaran: siapa lewat mana

```
Tablet BA, laptop Manager dan SPV  ---- internet (HTTPS) ---->  tractivity.regenesis.co.id  ---->  server Anda (Docker)
Anda (admin)  ---- OpenVPN ---->  jaringan kantor  ---->  SSH ke server  (tidak pernah dibuka ke internet)
```

- **Aplikasi harus bisa dibuka tanpa VPN.** DA bekerja di toko Guardian, bukan di kantor; memasang VPN di tiap tablet
  rumit dan tidak perlu. Yang melindungi aplikasi: HTTPS, kata sandi, sidik jari atau wajah (opsional), batas sesi, penguncian akun,
  pembatas laju dan semua pengamanan di `docs/DEPLOY.md` bagian 13.
- **VPN hanya untuk Anda**: untuk SSH ke server, mengunggah kode, dan memeriksa. Port SSH tidak dibuka ke internet.
- Di server hanya satu program yang dipasang: **Docker**. Basis data, aplikasi, cadangan harian dan pintu masuk
  HTTPS semuanya berjalan di dalam Docker lewat satu berkas (`docker/compose.yml`).

## Konfigurasi untuk server Anda (Ubuntu, IP publik 103.168.189.123)

Server Anda punya IP publik, jadi jalur yang dipakai adalah **A. Caddy**: tanpa Cloudflare, sertifikat HTTPS gratis dan otomatis dari Let's Encrypt.
Ringkasannya:

| Hal | Nilai |
|---|---|
| Alamat aplikasi | `https://tractivity.regenesis.co.id` |
| Catatan DNS (di pengelola DNS `regenesis.co.id`) | Tipe **A**, nama **`tractivity`**, nilai **`103.168.189.123`**, TTL 300 |
| Port yang dibuka ke internet | **TCP 80** dan **TCP 443** (opsional UDP 443) ke server ini. Port 22 (SSH) **tidak** dibuka ke internet; hanya lewat OpenVPN |
| Perintah pasang | `sudo bash docker/ops/install.sh --domain tractivity.regenesis.co.id --mode caddy --pilot-xlsx ~/"Database BA URIAGE AND STORE.xlsx"` |

Dua hal untuk dipastikan sebelum memasang:
1. **IP itu benar-benar milik server Anda.** Dari server jalankan `curl https://ifconfig.me`; hasilnya harus `103.168.189.123`. Bila berbeda,
   ada NAT (IP publik ada di router atau firewall): teruskan TCP 80 dan 443 ke IP LAN server dan beri server IP LAN tetap.
   Bila IP publik ada langsung di server, buka port 80 dan 443 di firewall penyedia (security group atau panel hosting) bila ada.
2. **Penyedia tidak memblokir port 80 dan 443 masuk.** Uji dari data seluler setelah pasang; bila sertifikat tidak terbit, lihat `dc logs caddy`.

Pemasang otomatis membuka 80 dan 443 di firewall Ubuntu (ufw) untuk mode `caddy` dan memeriksa apakah `tractivity.regenesis.co.id` sudah mengarah ke IP server.
Bagian 2 dan 3B di bawah hanya dipakai bila kelak pindah ke jaringan berIP CGNAT.

## 2. Pilih pintu masuk (5 menit)

Buka <https://ifconfig.me> dari komputer di jaringan server, lalu bandingkan dengan **IP WAN** di halaman admin router.

| Keadaan | Pakai | Yang Anda atur di luar server |
|---|---|---|
| IP sama, dan bukan `10.x`, `172.16-31.x`, `192.168.x`, `100.64-127.x` (punya **IP publik**) | **A. Caddy** (disarankan) | satu catatan DNS `A`, dua port di router |
| IP berbeda atau di rentang itu (**CGNAT**) | **B. Cloudflare Tunnel** | domain `regenesis.co.id` harus dikelola Cloudflare |

Catatan penting untuk B: agar Tunnel bekerja, **nameserver seluruh domain `regenesis.co.id`** dipindah ke Cloudflare. Itu
memengaruhi semua yang memakai domain itu (email, situs perusahaan). Salin dulu semua catatan DNS yang ada ke Cloudflare
sebelum memindah, atau minta pengelola domain melakukannya. Bila tidak mau, pakai A (butuh IP publik) atau domain
lain khusus untuk aplikasi ini.

## 3. Pengaturan DNS dan router

### A. Caddy
1. Di pengelola DNS `regenesis.co.id` (registrar atau hosting) buat catatan: tipe **A**, nama **`tractivity`**, nilai **`103.168.189.123`** (IP publik server Anda), TTL 300. Bila IP publik berubah-ubah, minta IP tetap ke penyedia internet, atau pakai
   layanan DNS dinamis dari pengelola DNS.
2. Di router: beri server **IP tetap** di jaringan kantor, lalu teruskan (port forward) **TCP 80 dan TCP 443** (opsional UDP 443) ke
   IP server itu. Port 80 diperlukan Let's Encrypt untuk menerbitkan sertifikat.
3. Ada penyedia internet yang memblokir port 80 atau 443 masuk. Bila sertifikat tidak mau terbit padahal DNS dan router benar,
   tanyakan itu ke penyedia, atau pakai B.

### B. Cloudflare Tunnel
1. Pindahkan domain ke Cloudflare (lihat catatan di atas), tunggu statusnya **Active**.
2. Dasbor Cloudflare, **Zero Trust**, **Networks**, **Tunnels**, **Create a tunnel**, jenis **Cloudflared**, nama `tractivity`.
3. Pilih tab **Docker** dan **salin hanya token** (mulai `eyJ`); jangan jalankan perintahnya. Simpan token untuk langkah 5.
4. Tab **Public Hostname**: subdomain `tractivity`, domain `regenesis.co.id`, jenis **HTTP**, URL **`app:3000`** (persis).
5. Di *SSL/TLS* pilih mode **Full** dan nyalakan **Always Use HTTPS**.

## 4. Bawa kode ke server lewat VPN

Sambungkan OpenVPN, lalu dari PowerShell di **folder proyek** di komputer Anda (dari mana pun yang punya SSH):

```powershell
tar --exclude=node_modules --exclude=.next --exclude=.git --exclude=secrets --exclude=backups `
    --exclude=test-results --exclude=playwright-report --exclude=.env --exclude="*.xlsx" `
    -czf ..\tractivity.tgz .
scp ..\tractivity.tgz "Database BA URIAGE AND STORE.xlsx" NAMAUSER@IP-SERVER:~/
```

(`IP-SERVER` adalah alamat server di jaringan kantor atau VPN. `.env`, kata sandi dan berkas Excel tidak ikut di arsip; Excel
dikirim terpisah dan hanya dipakai sekali untuk memuat data nyata.)

Di server (`ssh NAMAUSER@IP-SERVER`):

```bash
mkdir -p ~/tractivity && tar -xzf ~/tractivity.tgz -C ~/tractivity
```

## 5. Jalankan pemasang (10 sampai 20 menit)

Server: Ubuntu 22.04 atau 24.04, minimal 2 vCPU, 4 GB RAM, disk 30 GB.

```bash
cd ~/tractivity

# A. Caddy
sudo bash docker/ops/install.sh --domain tractivity.regenesis.co.id --mode caddy \
     --pilot-xlsx ~/"Database BA URIAGE AND STORE.xlsx"

# B. Cloudflare Tunnel
sudo bash docker/ops/install.sh --domain tractivity.regenesis.co.id --mode tunnel \
     --tunnel-token eyJ...TOKEN... --pilot-xlsx ~/"Database BA URIAGE AND STORE.xlsx"
```

Yang dikerjakannya, berurutan: memperbarui sistem; jam sinkron NTP dan zona Asia/Jakarta (sesi dan masuk dengan sidik jari bergantung pada jam);
memasang Docker; firewall (hanya SSH, ditambah 80 dan 443 untuk Caddy); fail2ban; pembaruan keamanan otomatis; membuat `.env` dengan
rahasia acak baru (tidak menimpa `.env` yang sudah ada); membangun dan menyalakan semuanya; menunggu sampai aplikasi siap;
memuat data nyata (31 SKU, wilayah, outlet, 4 DA, Manager, SPV) bila `--pilot-xlsx` diberikan; lalu menjalankan pemeriksa.
Aman dijalankan ulang.

Pilihan tambahan: `--ssh-from 10.8.0.0/24` membatasi SSH hanya dari subnet OpenVPN Anda (ganti sesuai subnet VPN Anda). **Cek
dulu dari alamat mana Anda terhubung**: di server jalankan `echo $SSH_CLIENT`; bila alamat pertama di sana bukan dalam subnet
yang Anda tulis, Anda akan terkunci dari SSH. Tanpa pilihan ini SSH terbuka untuk jaringan mana pun yang bisa menjangkau
server (aman bila server hanya terjangkau dari dalam kantor atau VPN).

Setelah selesai:

1. **Salin `.env` ke tempat aman di luar server** (pengelola kata sandi atau brankas). Tanpa `APP_SECRET` yang sama, semua
   semua perangkat harus mengaktifkan notifikasi lagi, dan salinan kata sandi basis data hilang.
2. Kata sandi sementara ada di `~/tractivity/secrets/akun-pilot.csv`. Bagikan langsung ke tiap orang, lalu **hapus berkas itu dan
   berkas Excel** dari server.
3. Buka **https://tractivity.regenesis.co.id** dari ponsel dengan data seluler (bukan wifi kantor, agar terbukti bisa diakses dari luar).

## 6. Bila tidak memakai `--pilot-xlsx`

Akun Manager pertama: isi `INITIAL_MANAGER_USERNAME` dan `INITIAL_MANAGER_NAME` di `.env`, lalu
`dc run --rm tools node_modules/.bin/tsx scripts/create-manager.ts`. Data nyata kapan saja:
`docs/DEPLOY.md` bagian 9. Perintah singkat `dc` dibuat oleh pemasang (sama dengan `docker compose --env-file .env -f docker/compose.yml`).

## 7. Hari pertama orang masuk

1. Tiap orang membuka alamat, masuk dengan kata sandi sementara, dan **wajib** mengganti kata sandi.
2. Setelah mengganti kata sandi, mereka langsung masuk. Sidik jari atau wajah bisa ditambahkan di halaman Akun.
3. DA memasang aplikasi di tablet: Chrome, menu titik tiga, **Instal aplikasi** (butuh HTTPS; sudah dipenuhi).
4. Manager membuat KPI dan target, dan mengganti nama "John Doe" dengan nama SPV (halaman Pengguna).

## 8. Keamanan: yang sudah otomatis dan yang harus Anda atur

| Hal | Status |
|---|---|
| HTTPS dengan sertifikat otomatis, HSTS, CSP ketat, cookie aman | Otomatis (Caddy atau Cloudflare, dan aplikasi) |
| Firewall: hanya SSH (dan 80/443 bila Caddy); basis data dan port 3000 tidak terbuka ke jaringan | Otomatis oleh pemasang, diperiksa oleh `doctor.sh` |
| fail2ban untuk SSH, pembaruan keamanan otomatis, jam NTP | Otomatis |
| Rahasia acak, `.env` hanya dibaca pemiliknya | Otomatis |
| Penguncian akun, pembatas laju, batas sesi, sidik jari atau wajah, log audit | Sudah ada di aplikasi |
| Cadangan basis data harian di `~/tractivity/backups` (14 hari) | Otomatis; **salinan keluar server perlu Anda atur** |
| **Masuk SSH hanya dengan kunci**, bukan kata sandi | **Anda atur** (di bawah) |
| **Salinan cadangan di mesin lain** (NAS atau komputer kantor, lewat VPN) | **Anda atur** (di bawah) |
| **Salinan `.env`** di tempat aman | **Anda lakukan** |
| Keamanan server OpenVPN Anda (sertifikat per orang, cabut yang tidak dipakai) | **Tanggung jawab Anda** |
| Uji pemulihan cadangan sekali | **Anda lakukan**: `bash docker/ops/restore-test.sh backups/NAMA.dump` |

SSH dengan kunci (dari komputer Anda): `ssh-keygen -t ed25519`, lalu `ssh-copy-id NAMAUSER@IP-SERVER`. Setelah masuk dengan
kunci berhasil, di server: `sudo sed -i 's/^#\?PasswordAuthentication .*/PasswordAuthentication no/' /etc/ssh/sshd_config && sudo systemctl reload ssh`.
**Uji dulu sesi SSH kedua** sebelum menutup yang pertama.

Salinan cadangan keluar server (jalankan dari mesin lain, lewat VPN, misalnya tiap hari lewat cron):
`rsync -av NAMAUSER@IP-SERVER:~/tractivity/backups/ /lokasi/aman/tractivity-backups/`

Pemeriksaan rutin: `bash docker/ops/doctor.sh` (tiap kali selesai memperbarui, dan sesekali). Bisa dijadwalkan:
`crontab -e` lalu `0 8 * * * cd ~/tractivity && bash docker/ops/doctor.sh >> ~/doctor.log 2>&1`.

## 9. Bila ada yang tidak jalan

| Gejala | Penyebab biasa | Tindakan |
|---|---|---|
| Alamat tidak terbuka dari luar, Caddy | DNS belum menyebar, port belum diteruskan, atau CGNAT | `dc logs caddy`; cek `nslookup tractivity.regenesis.co.id`; uji dari data seluler; ulangi bagian 2 |
| Alamat terbuka dari data seluler tetapi tidak dari wifi kantor | router tidak mendukung akses ke alamat publik sendiri dari dalam (hairpin NAT) | pakai DNS internal yang mengarah ke IP server, atau uji dari luar saja |
| Sertifikat tidak terbit | port 80 diblokir atau DNS salah | `dc logs caddy` menyebut alasannya |
| Cloudflare "502" atau "Bad gateway" | Public Hostname salah | URL harus `app:3000` jenis HTTP; `dc ps` |
| Masuk berhasil tetapi tindakan ditolak ("Origin") | alamat yang diketik tidak sama dengan `APP_URL` | selalu buka `https://tractivity.regenesis.co.id` (bukan IP); `APP_URL` di `.env` harus persis sama |
| Sesi berakhir terlalu cepat atau sidik jari ditolak | jam server menyimpang | `timedatectl`; `sudo timedatectl set-ntp true` |
| Aplikasi tidak naik | kata sandi basis data di `.env` berubah setelah volume dibuat | `dc logs migrate app`; `docs/DEPLOY.md` bagian 13 dan 14 |

## 10. Memperbarui nanti

Di komputer Anda buat arsip baru (bagian 4) dan kirim, lalu di server: `tar -xzf ~/tractivity.tgz -C ~/tractivity && cd ~/tractivity && bash docker/ops/update.sh`.
Skrip itu mencadangkan dulu, membangun, menerapkan migrasi, menyalakan ulang, dan menunggu aplikasi siap. `.env`, data dan cadangan tidak tersentuh
(arsip tidak memuatnya).

Perintah harian: `dc ps`, `dc logs -f app`, `dc exec backup /ops/backup.sh` (cadangan sekarang). **Jangan pernah** menjalankan
`dc down -v` di server berisi data: itu menghapus basis data.
