import { BRAND } from '@/lib/brand';

/**
 * Text of every "are you sure?" dialog and of the toasts that follow. Each dialog says what will
 * happen in a sentence or two and uses a specific verb on its button, never "OK". Dashboard texts
 * use the neutral form; the DA texts say "kamu".
 */
export const idConfirm = {
  discard: {
    title: 'Buang perubahan?',
    body: 'Yang sudah kamu isi belum disimpan dan akan hilang.',
    confirm: 'Ya, buang',
    keep: 'Lanjut mengisi',
  },

  signOut: {
    title: `Keluar dari ${BRAND.name}?`,
    body: 'Anda perlu masuk lagi untuk memakai aplikasi ini.',
    bodyBa: 'Kamu perlu masuk lagi untuk memakai aplikasi ini.',
    confirm: 'Ya, keluar',
    pendingTitle: 'Masih ada data yang belum terkirim',
    pendingBody:
      '{summary} Kalau keluar sekarang, catatan itu tetap tersimpan di tablet ini dan baru terkirim setelah kamu masuk lagi dengan akun ini dan ada sinyal. Jangan hapus data Chrome sebelum itu.',
    pendingCount: 'Ada {n} catatan menunggu terkirim.',
    failedCount: '{n} catatan ditolak server dan perlu kamu lihat.',
    wait: 'Tunggu sinkron',
    leaveAnyway: 'Keluar tetap',
    synced: 'Semua data sudah tersimpan',
    syncedBody: 'Sekarang kamu bisa keluar dengan aman.',
    stillWaiting: 'Masih ada data yang menunggu sinyal',
    stillWaitingBody:
      'Biarkan aplikasi terbuka sampai ikon di pojok atas berubah menjadi "Semua tersimpan".',
  },

  device: {
    title: 'Keluarkan perangkat ini?',
    body: 'Perangkat itu langsung keluar dari akun dan harus masuk lagi dengan kata sandi.',
    confirm: 'Ya, keluarkan',
  },

  trusted: {
    title: 'Cabut kepercayaan perangkat ini?',
    body: 'Di perangkat itu kode 2FA diminta lagi saat masuk berikutnya.',
    confirm: 'Ya, cabut',
  },

  recovery: {
    title: 'Buat kode pemulihan baru?',
    body: 'Kode pemulihan yang lama tidak berlaku lagi. Simpan yang baru di tempat aman.',
    confirm: 'Ya, buat kode baru',
  },

  kpi: {
    createTitle: 'Simpan KPI "{name}"?',
    createBody: 'KPI berlaku mulai {date}. Periode yang sudah lewat tidak berubah.',
    createConfirm: 'Simpan KPI',
    editTitle: 'Simpan perubahan KPI "{name}"?',
    editBody:
      'Versi baru berlaku mulai {date}. Versi lama tetap dipakai untuk periode sebelum tanggal itu.',
    retroTitle: 'Simpan koreksi surut KPI "{name}"?',
    retroBody:
      'Hasil semua periode sejak {date} akan berubah. Alasan Anda tercatat di log audit dan tindakan ini tidak bisa dibatalkan otomatis.',
    retroConfirm: 'Ya, simpan koreksi surut',
    saved: 'KPI tersimpan',
  },

  target: {
    createTitle: 'Simpan target?',
    createBody:
      '{n} tujuan akan mendapat target. Berlaku mulai {date}; periode yang sudah lewat tidak berubah.',
    createConfirm: 'Simpan target',
    editTitle: 'Simpan perubahan target?',
    editBody:
      'Versi baru berlaku mulai {date}. Versi lama tetap dipakai untuk periode sebelum tanggal itu.',
    retroTitle: 'Simpan koreksi surut target?',
    retroBody: 'Hasil semua periode sejak {date} akan berubah. Alasan Anda tercatat di log audit.',
    retroConfirm: 'Ya, simpan koreksi surut',
    copyTitle: 'Salin target ke {n} tujuan?',
    copyBody:
      'Target yang sama dibuat untuk tujuan itu, mulai {date}. Tujuan yang sudah punya target dilewati.',
    copyConfirm: 'Ya, salin target',
    saved: 'Target tersimpan',
  },

  daysOff: {
    addTitle: 'Tandai hari tidak bekerja?',
    addBody:
      '{people} DA, {range}. Target yang proporsional dihitung ulang tanpa hari itu. DA tetap bisa bekerja pada hari itu.',
    addConfirm: 'Tandai',
    removeTitle: 'Hapus tanda hari tidak bekerja?',
    removeBody:
      '{name}, {date}. Target yang proporsional dihitung ulang dengan hari itu sebagai hari kerja.',
    removeConfirm: 'Ya, hapus tanda',
    removed: 'Tanda dihapus',
  },

  user: {
    createTitle: 'Buat akun {name}?',
    createBody:
      'Peran {role}. Kata sandi sementara tampil satu kali setelah ini dan harus diganti saat masuk pertama kali.',
    createConfirm: 'Buat akun',
    deactivateTitle: 'Nonaktifkan akun {name}?',
    deactivateBody:
      'Akun tidak bisa masuk lagi dan semua perangkatnya keluar. Riwayat penjualan tetap utuh dan akun bisa diaktifkan lagi.',
    deactivateConfirm: 'Ya, nonaktifkan',
    activateTitle: 'Aktifkan lagi akun {name}?',
    activateBody: 'Akun bisa masuk lagi dengan kata sandi yang ada.',
    activateConfirm: 'Ya, aktifkan',
    saveTitle: 'Simpan perubahan akun {name}?',
    saveBody: 'Perubahan berlaku segera dan tercatat di log audit.',
    saveConfirm: 'Simpan perubahan',
  },

  master: {
    deactivateTitle: 'Nonaktifkan {kind} "{name}"?',
    deactivateBody:
      'Tidak muncul lagi di pilihan baru. Data yang sudah tercatat tetap ada dan bisa diaktifkan lagi.',
    deactivateConfirm: 'Ya, nonaktifkan',
    activateTitle: 'Aktifkan lagi {kind} "{name}"?',
    activateBody: 'Muncul lagi di pilihan baru.',
    activateConfirm: 'Ya, aktifkan',
    kind: { region: 'wilayah', outlet: 'outlet', product: 'produk' },
  },

  settings: {
    saveTitle: 'Simpan pengaturan?',
    saveBody:
      'Berlaku untuk seluruh aplikasi mulai sekarang (warna status, batas input, ambang anomali) dan tercatat di log audit.',
    saveConfirm: 'Simpan pengaturan',
    resetTitle: 'Kembalikan ke nilai bawaan?',
    resetBody:
      'Semua isian di formulir ini kembali ke nilai bawaan. Belum tersimpan sampai Anda menyimpannya.',
    resetConfirm: 'Ya, kembalikan',
  },

  guardian: {
    finalizeTitle: 'Selesaikan dan rekonsiliasi bulan {month}?',
    finalizeBody:
      'Bulan itu menjadi Final dan menggantikan laporan Final sebelumnya bila ada. {unmatched}',
    unmatched: '{n} baris yang belum cocok tidak dihitung.',
    finalizeConfirm: 'Ya, selesaikan',
  },

  import: {
    title: 'Simpan impor {kind}?',
    body: '{created} baru dan {updated} diperbarui. Tercatat di log audit.',
    confirm: 'Simpan impor',
    kind: { regions: 'wilayah', outlets: 'outlet', products: 'produk', users: 'akun DA' },
  },

  shift: {
    closeTitle: 'Tutup hari kerja?',
    closeBody: 'Setelah ditutup, penjualan tidak bisa ditambah lagi. Koreksi hanya lewat Manager.',
    closeConfirm: 'Ya, tutup hari kerja',
    closeForTitle: 'Tutup hari kerja {name} atas namanya?',
    closeForBody:
      'Hari kerja {date} di {outlet} ditutup memakai stok akhir yang Anda isi. Tercatat di log audit dengan alasan Anda.',
    closeForConfirm: 'Ya, tutup atas nama DA',
    closeForReason: 'Alasan',
    closeForDone: 'Hari kerja ditutup',
  },

  sale: {
    voidTitle: 'Batalkan transaksi ini?',
    voidBody: 'Transaksi tidak dihitung lagi. Pembatalan ini tercatat dan tidak bisa dibatalkan.',
    voidConfirm: 'Ya, batalkan',
    voidReason: 'Alasan pembatalan',
    voidPlaceholder: 'Contoh: salah input produk',
    voided: 'Transaksi dibatalkan',
  },

  anomaly: {
    ignored: 'Ditandai diabaikan',
    seen: 'Ditandai dilihat',
    undone: 'Dikembalikan',
  },

  connection: {
    offline: 'Kamu sedang offline',
    offlineBody: 'Catatan tetap tersimpan di tablet dan terkirim saat ada sinyal.',
    online: 'Kembali online',
    onlineBody: 'Data yang menunggu mulai dikirim.',
    synced: 'Semua data tersinkron',
  },

  rateLimit: {
    title: 'Terlalu banyak permintaan',
    body: 'Server meminta kamu menunggu. Tombol aktif lagi dalam {n} detik. Catatan yang belum terkirim tidak hilang.',
  },

  session: {
    title: 'Sesi berakhir',
    body: 'Masuk lagi untuk melanjutkan. Catatan yang belum terkirim tetap tersimpan di perangkat ini dan terkirim setelah kamu masuk dengan akun yang sama.',
    confirm: 'Masuk lagi',
    later: 'Nanti',
    landedBody:
      'Sesi kamu berakhir, jadi kamu dibawa ke halaman masuk. Masuk lagi untuk melanjutkan. Catatan yang belum terkirim tetap tersimpan di perangkat ini.',
    landedConfirm: 'Mengerti',
  },
};
