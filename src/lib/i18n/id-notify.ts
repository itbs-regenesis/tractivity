/**
 * Texts of the push notifications (D147): the settings card on the account page and the
 * messages the server sends. Indonesian only. BA messages say "kamu", staff messages say "Anda".
 */
export const idNotify = {
  card: {
    title: 'Notifikasi',
    intro:
      'Dapatkan pengingat dan kabar penting langsung di layar, walau aplikasi sedang ditutup. Kamu bisa mematikannya kapan saja.',
    introStaff:
      'Dapatkan kabar penting langsung di layar, walau aplikasi sedang ditutup. Anda bisa mematikannya kapan saja.',
    enable: 'Aktifkan di perangkat ini',
    enabling: 'Meminta izin...',
    disable: 'Matikan di perangkat ini',
    test: 'Kirim notifikasi uji',
    testSent: 'Notifikasi uji dikirim. Biasanya tiba dalam beberapa detik.',
    testNone: 'Belum ada perangkat yang aktif untuk menerima notifikasi.',
    on: 'Aktif di perangkat ini',
    off: 'Belum aktif di perangkat ini',
    devices: '{n} perangkat aktif',
    kindsTitle: 'Yang ingin diterima',
    saved: 'Pengaturan tersimpan.',
    loadFailed: 'Pengaturan notifikasi belum bisa dimuat.',
    unsupported:
      'Peramban ini belum mendukung notifikasi. Coba Chrome di Android atau komputer, atau pasang aplikasi ke layar utama.',
    iosHint:
      'Di iPhone dan iPad, tambahkan aplikasi ke layar utama lebih dulu (Bagikan, lalu Tambah ke Layar Utama), buka dari sana, baru aktifkan notifikasi.',
    denied:
      'Izin notifikasi ditolak di peramban. Buka pengaturan situs di peramban, izinkan Notifikasi, lalu muat ulang halaman.',
    notConfigured:
      'Notifikasi belum disiapkan di server. Minta administrator mengisi kunci VAPID (lihat panduan penyebaran).',
    failed: 'Notifikasi belum bisa diaktifkan. Coba lagi sebentar lagi.',
  },
  prompt: {
    title: 'Aktifkan notifikasi?',
    body: 'Kami akan mengirim pengingat dan kabar penting. Kamu yang memutuskan, dan bisa mematikannya kapan saja.',
    bodyStaff:
      'Kami akan mengirim kabar penting seperti temuan yang perlu dilihat. Anda yang memutuskan, dan bisa mematikannya kapan saja.',
    yes: 'Aktifkan',
    later: 'Nanti saja',
  },
  kinds: {
    SHIFT_REMINDER: {
      label: 'Pengingat mulai kerja',
      hint: '10 menit sebelum jam shift dimulai, bila kamu belum membuka hari.',
    },
    CLOSE_REMINDER: {
      label: 'Pengingat tutup hari',
      hint: 'Saat shift selesai dan hari kerja masih terbuka.',
    },
    BA_NOT_STARTED: {
      label: 'BA belum mulai kerja',
      hint: '30 menit setelah jam shift dimulai, bila ada BA yang belum membuka hari.',
    },
    ATTENTION: {
      label: 'Perlu dilihat',
      hint: 'Ada temuan baru di halaman Perlu dilihat.',
    },
    LOW_SCORECARD: {
      label: 'Scorecard rendah',
      hint: 'Ada scorecard toko dengan skor di bawah 50 persen.',
    },
  } as Record<string, { label: string; hint: string }>,
  messages: {
    test: {
      title: 'Notifikasi aktif',
      body: 'Tractivity bisa mengirim notifikasi ke perangkat ini.',
    },
    shiftReminder: {
      title: 'Sebentar lagi mulai kerja',
      body: 'Shift {shift} mulai pukul {start}. Buka hari dan hitung stok awal ya.',
    },
    closeReminder: {
      title: 'Jangan lupa tutup hari',
      body: 'Shift {shift} sudah selesai. Hitung stok akhir lalu tutup hari.',
    },
    notStarted: {
      title: 'BA belum mulai kerja',
      one: '{names} belum membuka hari.',
      many: '{names} dan {n} lainnya belum membuka hari.',
    },
    attention: {
      title: 'Perlu dilihat',
      one: 'Ada 1 temuan baru.',
      many: 'Ada {n} temuan baru.',
    },
    lowScorecard: {
      title: 'Scorecard rendah',
      body: '{store} mendapat skor {percent} persen.',
    },
  },
} as const;
