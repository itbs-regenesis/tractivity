/**
 * Texts of the push notifications (D147): the settings card on the account page and the
 * messages the server sends. Indonesian only. DA messages say "kamu", staff messages say "Anda".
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
    failed: 'Notifikasi belum bisa diaktifkan. Coba lagi sebentar lagi.',
    statusOn: 'Notifikasi push: aktif.',
    statusOff: 'Notifikasi push: belum dikonfigurasi di server (kunci VAPID belum diisi).',
    statusBroken: 'Notifikasi push: tidak bisa dipakai, kunci VAPID di server salah.',
    adminHint: 'Beri tahu administrator. Langkahnya ada di docs/runbooks/PUSH_NOTIFICATIONS.md.',
    jobOff: 'Pengirim otomatis dimatikan di server (NOTIFY_JOB=off): hanya tombol uji yang jalan.',
    testFailedTitle: 'Notifikasi uji tidak terkirim',
  },
  statusReason: {
    NO_KEYS: 'kunci VAPID belum diisi di server',
    ONE_KEY_MISSING: 'hanya satu dari dua kunci VAPID yang diisi',
    BAD_PUBLIC_KEY: 'kunci publik VAPID bukan kunci yang sah',
    BAD_PRIVATE_KEY: 'kunci privat VAPID bukan kunci yang sah',
    KEYS_DO_NOT_MATCH: 'kunci publik dan privat VAPID bukan pasangan',
  } as Record<string, string>,
  testReason: {
    OK: 'Notifikasi uji dikirim. Biasanya tiba dalam beberapa detik.',
    NO_DEVICES:
      'Belum ada perangkat yang aktif untuk menerima notifikasi. Ketuk Aktifkan di perangkat ini dulu.',
    DEVICE_GONE:
      'Perangkat ini sudah tidak dikenal layanan push (langganan kedaluwarsa atau data peramban dihapus). Langganannya dibuang; aktifkan lagi di perangkat ini.',
    KEYS_REFUSED:
      'Layanan push menolak kunci server. Biasanya kunci VAPID di server berubah setelah perangkat berlangganan: matikan lalu aktifkan lagi di perangkat ini. Bila tetap gagal, beri tahu administrator.',
    BAD_REQUEST:
      'Layanan push menolak pesannya (kode {status}). Matikan lalu aktifkan lagi di perangkat ini.',
    RATE_LIMITED:
      'Layanan push meminta menunggu (terlalu banyak pesan). Coba lagi beberapa menit lagi.',
    PUSH_SERVICE_ERROR:
      'Layanan push sedang bermasalah (kode {status}). Itu di luar aplikasi; coba lagi nanti.',
    UNREACHABLE:
      'Server tidak bisa menjangkau layanan push. Administrator perlu memeriksa koneksi internet keluar dan DNS server.',
    FAILED: 'Pengiriman gagal (kode {status}). Beri tahu administrator.',
  } as Record<string, string>,
  admin: {
    title: 'Notifikasi push',
    state: 'Status',
    job: 'Pengirim otomatis',
    jobRunning: 'Berjalan, terakhir {time}',
    jobNever: 'Belum pernah berjalan sejak aplikasi menyala',
    jobDisabled: 'Dimatikan (NOTIFY_JOB=off)',
    jobError: 'Terakhir bermasalah: {error}',
    devices: 'Perangkat berlangganan',
    people: 'Orang berlangganan',
    failing: 'Perangkat yang gagal berturut-turut',
    sent24: 'Terkirim 24 jam terakhir',
    howTo: 'Langkah memperbaiki ada di docs/runbooks/PUSH_NOTIFICATIONS.md.',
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
      label: 'DA belum mulai kerja',
      hint: '30 menit setelah jam shift dimulai, bila ada DA yang belum membuka hari.',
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
      title: 'DA belum mulai kerja',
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
