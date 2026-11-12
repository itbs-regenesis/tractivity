import { WORK_SHIFTS } from '@/domain/work-shift';

/**
 * Text of the Revision 4 dashboard pages: live store stock, scorecards, store classes, the activity
 * feed and the Superadmin pages. Neutral form ("Anda"). Merged into `idStaff`.
 */
export const idAdmin = {
  workShift: {
    label: 'Shift',
    PAGI: WORK_SHIFTS.PAGI.label,
    MIDDLE: WORK_SHIFTS.MIDDLE.label,
    SIANG: WORK_SHIFTS.SIANG.label,
    none: 'Belum dipilih',
  } as Record<string, string>,

  activity: {
    title: 'Aktivitas',
    subtitle: 'Semua catatan BA dan SPV, terbaru di atas, diperbarui otomatis.',
    kind: {
      SHIFT_OPENED: 'Hari kerja dibuka',
      SHIFT_CLOSED: 'Hari kerja ditutup',
      SALE: 'Penjualan',
      TRAFFIC: 'Data Traffic',
      STOCK_VISIT: 'Kunjungan stok',
      SCORECARD: 'Scorecard',
    } as Record<string, string>,
    summary: {
      SHIFT_OPENED: 'membuka hari kerja shift {shift}, {products} produk dihitung',
      SHIFT_OPENED_NOSHIFT: 'membuka hari kerja, {products} produk dihitung',
      SHIFT_CLOSED: 'menutup hari kerja, {units} unit dalam {transactions} transaksi',
      SALE: 'mencatat {units} unit ({items} produk)',
      TRAFFIC: 'mencatat traffic: {visitors} pengunjung, {approached} didekati',
      STOCK_VISIT: 'menghitung stok {items} produk, {low} menipis',
      SCORECARD: 'mengisi scorecard, skor {score}',
      SCORECARD_NOSCORE: 'mengisi scorecard',
    } as Record<string, string>,
    allKinds: 'Semua jenis',
    empty: 'Belum ada aktivitas.',
    emptyHint: 'Catatan akan muncul di sini begitu BA atau SPV mulai bekerja.',
    loadFailed: 'Aktivitas belum bisa dimuat.',
    live: 'Langsung',
    updatedAt: 'Diperbarui {time}',
  },
};
