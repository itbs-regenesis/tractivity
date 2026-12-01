# Menyiapkan repositori GitHub

Untuk pemilik. Sekali saja: membuat repositori privat, mendorong kode, tag, dan rilis, lalu mengunci pengaturannya. Setelah
itu rilis berikutnya mengikuti [`RELEASING.md`](RELEASING.md).

## 0. Sebelum mendorong

Repositori lokal sudah disiapkan: cabang `main` sama dengan versi yang berjalan di server ditambah dokumen rilis, dan sepuluh tag
beranotasi `v0.1.0` sampai `v1.0.0`. Periksa di folder proyek:

```bash
git status                # harus kosong
git branch                # main dan launch-production
git tag -n1               # sepuluh tag dengan judulnya
```

Yang **tidak** ikut terdorong (diabaikan Git): `.env`, `secrets/`, `backups/`, `data-history/`, semua berkas Excel dan PDF di
folder proyek, daftar akun, log, dan keluaran build. Pemindai gitleaks atas seluruh riwayat (133 commit) tidak menemukan rahasia.

Catatan riwayat: daftar harga Guardian (PDF) dan `QA_PILOT_TESTING.xlsx` pernah di-commit pada 7 dan 10 November lalu dihapus pada
12 November. Atas keputusan pemilik keduanya tetap ada di riwayat lama, sehingga siapa pun yang punya akses ke repositori bisa
membukanya. Itu alasan tambahan repositori ini harus privat.

## 1. Buat repositori

Di GitHub: **New repository**.

- Owner: akun atau organisasi perusahaan.
- Nama: misalnya `tractivity`.
- Visibility: **Private**.
- Jangan centang README, .gitignore, atau license (sudah ada di repositori lokal).

## 2. Dorong kode, cabang, dan tag

Ganti `URL` dengan alamat repositori (misalnya `https://github.com/NAMA/tractivity.git`).

```bash
git remote add origin URL
git push -u origin main
git push origin launch-production
```

Dorong tag **satu per satu**, dari yang tertua. GitHub tidak menjalankan alur kerja bila lebih dari tiga tag didorong sekaligus,
sedangkan setiap tag perlu alur `Release` untuk menjadi GitHub Release.

PowerShell:

```powershell
foreach ($t in git tag --sort=v:refname) { git push origin $t; Start-Sleep -Seconds 5 }
```

Git Bash:

```bash
for t in $(git tag --sort=v:refname); do git push origin "$t"; sleep 5; done
```

Hasil di tab **Actions**: sepuluh jalannya alur `Release`, semuanya hijau. Di halaman **Releases**: sepuluh rilis, dan
`Tractivity 1.0.0` bertanda **Latest**. Rilis yang tidak terbentuk bisa dibuat dari Actions, alur Release, **Run workflow**,
isi nama tagnya.

## 3. Kunci pengaturan

Di **Settings** repositori:

1. **General**: Default branch `main`. Pull Requests: izinkan hanya *Squash merging* atau *Merge commits* sesuai selera tim;
   centang *Automatically delete head branches*.
2. **Rules, Rulesets, New branch ruleset** untuk `main`:
   - Restrict deletions, Block force pushes.
   - Require a pull request before merging (1 persetujuan bila ada pengembang kedua).
   - Require status checks to pass: `Lint, types, unit tests, build`, `Integration tests (PostgreSQL)`, `Secret scan`
     (muncul di daftar setelah CI berjalan sekali).
   - Bypass list: hanya pemilik, untuk keadaan darurat.
3. **Rules, Rulesets, New tag ruleset** untuk pola `v*`: Restrict creations untuk selain pemilik, Restrict updates, Restrict
   deletions. Tag rilis tidak boleh dipindah atau dihapus.
4. **Actions, General**: Workflow permissions *Read repository contents* (bawaan). Alur `Release` meminta izin tulis sendiri
   hanya untuk membuat rilis.
5. **Advanced Security** (nama menunya bisa *Code security*): nyalakan *Dependency graph*, *Dependabot alerts*, dan *Dependabot
   security updates*. Bila paket akun Anda menyediakannya untuk repositori privat, nyalakan juga *Secret scanning* dan *Push
   protection*. Pemindai gitleaks di CI tetap berjalan untuk setiap push.
6. **Collaborators**: undang hanya yang perlu, dengan peran serendah mungkin (*Read* untuk yang hanya membaca, *Write* untuk
   pengembang). Wajibkan 2FA di akun GitHub setiap anggota.

## 4. Sesudahnya

- CI berjalan pada setiap push ke `main` dan setiap PR (lint, tipe, tes unit, build, tes integrasi, pemindai rahasia). Tes ujung
  ke ujung berjalan di `main` dan pada PR berlabel `e2e`. Repositori privat memakai kuota menit Actions akun Anda.
- Dependabot membuka PR pembaruan paket tiap Senin. Gabungkan hanya bila CI hijau, lalu rilis sebagai PATCH.
- Cabang `launch-production` bisa dihapus setelah Anda yakin `main` dipakai sebagai satu-satunya cabang rilis.
