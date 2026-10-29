/**
 * How the columns of a Guardian report map to what the reconciliation needs. Indexes are 0-based
 * positions in the sheet, so a file with repeated or empty header names still works.
 */
export type ColumnMapping = {
  /** Index of the header row; data starts on the next row. */
  headerRow: number;
  outlet: number;
  product: number;
  qty: number;
  /** Optional date column (not used by the monthly reconciliation yet, kept for the record). */
  date: number | null;
  /**
   * The outlet name appears once per group (a heading line or a merged cell) and the lines below
   * take it. Off by default.
   */
  fillDownOutlet?: boolean;
};
