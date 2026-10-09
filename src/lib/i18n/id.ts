import type { ErrorCode } from '@/domain/errors';

/**
 * Single source of all user visible text (Indonesian). No string literals in components.
 * BA screens use "kamu"; supervisor screens use the neutral form.
 */
export const id = {
  app: {
    name: 'Uriage Sales',
    shortName: 'Uriage',
    description: 'Catat penjualan dan pantau stok Uriage di outlet Guardian.',
  },

  common: {
    close: 'Tutup',
    cancel: 'Batal',
    save: 'Simpan',
    confirm: 'Konfirmasi',
    retry: 'Coba lagi',
    back: 'Kembali',
    search: 'Cari',
    loading: 'Memuat',
    soon: 'Segera',
    skipToContent: 'Lewati ke konten utama',
  },

  nav: {
    ba: {
      label: 'Navigasi utama',
      home: 'Beranda',
      sell: 'Jual',
      stock: 'Stok',
      history: 'Riwayat',
      account: 'Akun',
    },
    spv: {
      label: 'Navigasi supervisor',
      dashboard: 'Dasbor',
      analytics: 'Analitik',
      stock: 'Stok',
      approvals: 'Persetujuan',
      sales: 'Penjualan',
      promo: 'Promo',
      targets: 'Target',
      master: 'Data master',
      audit: 'Log audit',
      settings: 'Pengaturan',
      more: 'Lainnya',
    },
  },

  theme: {
    label: 'Tema tampilan',
    system: 'Ikuti sistem',
    light: 'Terang',
    dark: 'Gelap',
  },

  offline: {
    title: 'Kamu sedang offline',
    body: 'Periksa sinyal atau wifi kamu, lalu coba lagi.',
  },

  // Messages for the typed errors in src/domain/errors.ts. {name} is filled from error details.
  errors: {
    STOCK_INSUFFICIENT: 'Stok tidak cukup: tersisa {available}',
    INVALID_MOVEMENT: 'Mutasi stok tidak valid.',
    INVALID_AMOUNT: 'Jumlah uang atau persentase tidak valid.',
  } satisfies Record<ErrorCode, string>,

  states: {
    errorTitle: 'Terjadi kesalahan',
    errorBody: 'Coba lagi sebentar lagi. Kalau terus berulang, hubungi supervisor.',
  },

  shell: {
    ba: {
      homeTitle: 'Beranda',
      emptyTitle: 'Belum ada data',
      emptyBody: 'Bagian ini sedang disiapkan. Nanti kamu bisa mencatat penjualan dari sini.',
    },
    spv: {
      dashboardTitle: 'Dasbor',
      emptyTitle: 'Belum ada data',
      emptyBody: 'Bagian ini sedang disiapkan. Ringkasan tim akan tampil di sini.',
    },
    entry: {
      title: 'Pilih tampilan',
      body: 'Masuk dan pilihan peran ditambahkan pada fase berikutnya. Untuk sementara pilih tampilan di bawah.',
      ba: 'Beauty Advisor',
      spv: 'Supervisor',
    },
  },
} as const;

export type Dictionary = typeof id;
