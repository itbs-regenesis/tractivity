import type { BusinessDate } from '../dates';
import { parseBusinessDate } from '../dates';
import type { ColumnMapping } from './mapping';

/** Header words that identify each column, in Indonesian and English. */
const SYNONYMS: Record<'outlet' | 'product' | 'qty' | 'date', string[]> = {
  outlet: [
    'outlet',
    'nama outlet',
    'toko',
    'nama toko',
    'store',
    'store name',
    'cabang',
    'branch',
    'lokasi',
  ],
  product: [
    'produk',
    'nama produk',
    'product',
    'product name',
    'item',
    'item name',
    'description',
    'deskripsi',
    'barang',
    'nama barang',
    'artikel',
    'article',
    'sku name',
  ],
  qty: [
    'qty',
    'quantity',
    'jumlah',
    'unit',
    'units',
    'terjual',
    'qty terjual',
    'qty sold',
    'sold',
    'sales qty',
    'penjualan qty',
  ],
  date: ['tanggal', 'date', 'tgl', 'tanggal transaksi'],
};

const clean = (cell: string): string =>
  cell
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** How many of the first rows are searched for the header. */
const HEADER_SEARCH_ROWS = 15;

export type SuggestedMapping = {
  mapping: ColumnMapping;
  /** True when outlet, product and quantity were all found. */
  complete: boolean;
};

/**
 * Looks for the header row (the first row that names at least two of the needed columns) and maps
 * each column by its header. Whatever it cannot find stays at -1 for the person to choose.
 */
export function suggestMapping(grid: ReadonlyArray<ReadonlyArray<string>>): SuggestedMapping {
  let best: { row: number; found: number; mapping: ColumnMapping } | null = null;
  for (let row = 0; row < Math.min(grid.length, HEADER_SEARCH_ROWS); row++) {
    const cells = (grid[row] ?? []).map(clean);
    const find = (synonyms: string[]): number => {
      const exact = cells.findIndex((c) => synonyms.includes(c));
      if (exact >= 0) return exact;
      return cells.findIndex((c) => c !== '' && synonyms.some((s) => c.includes(s)));
    };
    const mapping: ColumnMapping = {
      headerRow: row,
      outlet: find(SYNONYMS.outlet),
      product: find(SYNONYMS.product),
      qty: find(SYNONYMS.qty),
      date: find(SYNONYMS.date) >= 0 ? find(SYNONYMS.date) : null,
    };
    const found = [mapping.outlet, mapping.product, mapping.qty].filter((i) => i >= 0).length;
    if (found >= 2 && (!best || found > best.found)) best = { row, found, mapping };
  }
  const mapping = best?.mapping ?? { headerRow: 0, outlet: -1, product: -1, qty: -1, date: null };
  return { mapping, complete: mapping.outlet >= 0 && mapping.product >= 0 && mapping.qty >= 0 };
}

/**
 * A whole number from a spreadsheet cell. Accepts "12", "12.0", "1.250" and "1,250" (thousands
 * separators); rejects fractions, negatives and text.
 */
export function parseQuantity(
  cell: string,
): { qty: number } | { error: 'empty' | 'negative' | 'invalid' } {
  const text = cell.trim().replace(/\s+/g, '');
  if (text === '') return { error: 'empty' };
  if (text.startsWith('-')) return { error: 'negative' };
  if (/^\d+$/.test(text)) return { qty: Number(text) };
  if (/^\d+[.,]0+$/.test(text)) return { qty: Number(text.split(/[.,]/)[0]) };
  if (/^\d{1,3}([.,]\d{3})+$/.test(text)) return { qty: Number(text.replace(/[.,]/g, '')) };
  return { error: 'invalid' };
}

/** A calendar date from 'YYYY-MM-DD', 'DD/MM/YYYY' or 'DD-MM-YYYY', or null. */
export function parseCellDate(cell: string): BusinessDate | null {
  const text = cell.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
  const candidate = iso
    ? `${iso[1]}-${iso[2]}-${iso[3]}`
    : dmy
      ? `${dmy[3]}-${String(dmy[2]).padStart(2, '0')}-${String(dmy[1]).padStart(2, '0')}`
      : null;
  if (!candidate) return null;
  try {
    return parseBusinessDate(candidate);
  } catch {
    return null;
  }
}

export type ReportRow = {
  rowNo: number;
  rawOutlet: string;
  rawProduct: string;
  qty: number;
  rowDate: BusinessDate | null;
};

export type RowIssue = {
  rowNo: number;
  reason: 'missing_name' | 'bad_quantity' | 'negative_quantity' | 'outside_month';
};

/** Data rows of the sheet under a mapping. `month` is 'YYYY-MM'; with a date column, other months are skipped. */
export function readRows(
  grid: ReadonlyArray<ReadonlyArray<string>>,
  mapping: ColumnMapping,
  month: string,
): { rows: ReportRow[]; issues: RowIssue[] } {
  const rows: ReportRow[] = [];
  const issues: RowIssue[] = [];
  for (let index = mapping.headerRow + 1; index < grid.length; index++) {
    const cells = grid[index] ?? [];
    const rowNo = index + 1;
    const rawOutlet = (cells[mapping.outlet] ?? '').trim();
    const rawProduct = (cells[mapping.product] ?? '').trim();
    const rawQty = cells[mapping.qty] ?? '';
    if (rawOutlet === '' && rawProduct === '' && rawQty.trim() === '') continue; // blank line
    if (rawOutlet === '' || rawProduct === '') {
      issues.push({ rowNo, reason: 'missing_name' });
      continue;
    }
    const qty = parseQuantity(rawQty);
    if ('error' in qty) {
      issues.push({
        rowNo,
        reason: qty.error === 'negative' ? 'negative_quantity' : 'bad_quantity',
      });
      continue;
    }
    const rowDate = mapping.date !== null ? parseCellDate(cells[mapping.date] ?? '') : null;
    if (rowDate !== null && !rowDate.startsWith(month)) {
      issues.push({ rowNo, reason: 'outside_month' });
      continue;
    }
    rows.push({ rowNo, rawOutlet, rawProduct, qty: qty.qty, rowDate });
  }
  return { rows, issues };
}
