/**
 * Closed sets of values shared by the database CHECK constraints, Zod schemas and the UI. The
 * database stores them as text with a CHECK (not a Postgres enum) so adding a value is a plain
 * migration instead of an ALTER TYPE. Values named in the spec are kept exactly as written.
 */

export const USER_ROLES = ['SUPERADMIN', 'MANAGER', 'SPV', 'BA'] as const;
export type UserRole = (typeof USER_ROLES)[number];

/** Roles that must use TOTP two factor authentication. */
export const TWO_FACTOR_ROLES: readonly UserRole[] = ['SUPERADMIN', 'MANAGER', 'SPV'];
export const isStaffRole = (role: UserRole): boolean => role !== 'BA';

/**
 * The Superadmin is a Manager with more power (D125): everything a Manager may do, a Superadmin may
 * do. Code that asks "is this a Manager?" asks this, so the Superadmin is never locked out of a
 * Manager screen by an equality check.
 */
export const isManagerRole = (role: UserRole): boolean =>
  role === 'MANAGER' || role === 'SUPERADMIN';

/** The three work shifts a DA chooses from when starting the day (D128). */
export const WORK_SHIFT_KEYS = ['PAGI', 'MIDDLE', 'SIANG'] as const;
export type WorkShiftKey = (typeof WORK_SHIFT_KEYS)[number];

export const SHIFT_STATUSES = ['OPEN', 'CLOSED'] as const;
export type ShiftStatus = (typeof SHIFT_STATUSES)[number];

/** BUKA = opening stock at the start of the work day, TUTUP = closing stock at the end. */
export const STOCK_COUNT_KINDS = ['BUKA', 'TUTUP'] as const;
export type StockCountKind = (typeof STOCK_COUNT_KINDS)[number];

export const PRODUCT_CHANNELS = ['RETAIL', 'MEDICAL & RETAIL'] as const;
export type ProductChannel = (typeof PRODUCT_CHANNELS)[number];

export const KPI_METRICS = [
  'unit_terjual',
  'unit_terjual_per_sku',
  'jumlah_transaksi',
  'unit_per_transaksi',
  'hari_aktif',
] as const;
export type KpiMetric = (typeof KPI_METRICS)[number];

export const KPI_PERIODS = ['DAILY', 'WEEKLY', 'MONTHLY', 'RANGE'] as const;
export type KpiPeriod = (typeof KPI_PERIODS)[number];

/** Most specific first: BA_OUTLET beats DA beats OUTLET beats ALL. */
export const TARGET_SCOPES = ['ALL', 'OUTLET', 'BA', 'BA_OUTLET'] as const;
export type TargetScope = (typeof TARGET_SCOPES)[number];

export const ANOMALY_KINDS = [
  'STOK_BERTAMBAH',
  'KLAIM_MELEBIHI_SELISIH',
  'TRANSAKSI_BERUNTUN',
  'DI_LUAR_JAM',
  'SINKRON_TERTUNDA',
  'BA_OUTLIER',
  'HARI_TIDAK_DITUTUP',
] as const;
export type AnomalyKind = (typeof ANOMALY_KINDS)[number];

export const ANOMALY_STATUSES = ['BARU', 'DILIHAT', 'ABAIKAN'] as const;
export type AnomalyStatus = (typeof ANOMALY_STATUSES)[number];

export const REPORT_STATUSES = ['UPLOADED', 'MAPPED', 'FINAL', 'REPLACED'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const RECONCILIATION_STATUSES = ['SESUAI', 'MELEBIHI', 'TIDAK_ADA_DI_LAPORAN'] as const;
export type ReconciliationStatus = (typeof RECONCILIATION_STATUSES)[number];

export const ALIAS_KINDS = ['OUTLET', 'PRODUCT'] as const;
export type AliasKind = (typeof ALIAS_KINDS)[number];
