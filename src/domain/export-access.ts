/**
 * Which downloads only a Manager (or the Superadmin) may take. They hold personal data of customers
 * or staff, the settings of the business, or the audit trail. Everything else is open to the SPV as
 * well, and the SPV's sales log never has the customer columns (R9). The server decides; the export
 * page reads this list only to hide what the person could not download anyway.
 */
export const MANAGER_ONLY_EXPORT_KINDS = [
  'pelanggan',
  'pengguna',
  'wilayah-outlet',
  'produk',
  'kpi',
  'target',
  'log-audit',
] as const;
