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

/** Zero-width characters and no-break spaces that spreadsheets and PDFs leave in cells. */
export function cleanCell(cell: string): string {
  return cell.replace(/[​-‍⁠﻿]/g, '').replace(/[   ]/g, ' ').trim();
}

const clean = (cell: string): string =>
  cleanCell(cell)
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
 * True when the sheet looks like a pivot table: one header row with several outlet names across
 * and the products down the first column, numbers in the cells between. The importer reads one
 * line per outlet and product, so such a file has to be turned around first.
 */
export function looksLikePivot(grid: ReadonlyArray<ReadonlyArray<string>>): boolean {
  if (suggestMapping(grid).complete) return false;
  for (let row = 0; row < Math.min(grid.length, HEADER_SEARCH_ROWS); row++) {
    const header = (grid[row] ?? []).map(cleanCell);
    const labels = header.slice(1).filter((c) => c !== '' && Number.isNaN(Number(c)));
    if (labels.length < 3) continue;
    const below = grid.slice(row + 1, row + 21);
    let numeric = 0;
    let cells = 0;
    for (const line of below) {
      for (const [i, cell] of line.map(cleanCell).entries()) {
        if (i === 0 || (header[i] ?? '') === '' || cell === '') continue;
        cells += 1;
        if ('qty' in parseQuantity(cell)) numeric += 1;
      }
    }
    if (cells >= 6 && numeric / cells >= 0.8) return true;
  }
  return false;
}

/**
 * A whole number from a spreadsheet cell, in Indonesian ("1.234") or English ("1,234") notation.
 * A negative number is a return and is written "-5" or "(5)". Accepts a zero fraction ("12,00",
 * "1.234,00", "1,234.00"); rejects a real fraction ("2,5") and anything that is not a number.
 */
export function parseQuantity(cell: string): { qty: number } | { error: 'empty' | 'invalid' } {
  let text = cleanCell(cell).replace(/\s+/g, '');
  if (text === '') return { error: 'empty' };
  let negative = false;
  const bracketed = /^\((.+)\)$/.exec(text);
  if (bracketed) {
    negative = true;
    text = bracketed[1] as string;
  }
  if (text.startsWith('-')) {
    negative = !negative;
    text = text.slice(1);
  } else if (text.startsWith('+')) {
    text = text.slice(1);
  }

  let digits: string | null = null;
  if (/^\d+$/.test(text)) digits = text;
  else if (/^\d+[.,]0+$/.test(text)) digits = text.split(/[.,]/)[0] as string;
  else if (/^\d{1,3}([.,]\d{3})+$/.test(text)) digits = text.replace(/[.,]/g, '');
  else {
    // thousands and a fraction of zeros: "1.234,00" or "1,234.00"
    const mixed = /^(\d{1,3}(?:\.\d{3})+),(\d+)$|^(\d{1,3}(?:,\d{3})+)\.(\d+)$/.exec(text);
    const whole = mixed?.[1] ?? mixed?.[3];
    const fraction = mixed?.[2] ?? mixed?.[4];
    if (whole && fraction && /^0+$/.test(fraction)) digits = whole.replace(/[.,]/g, '');
  }
  if (digits === null) return { error: 'invalid' };
  const qty = Number(digits);
  return { qty: negative ? -qty : qty };
}

const MONTH_NAMES: Record<string, number> = {
  jan: 1,
  januari: 1,
  january: 1,
  feb: 2,
  februari: 2,
  february: 2,
  pebruari: 2,
  mar: 3,
  maret: 3,
  march: 3,
  apr: 4,
  april: 4,
  mei: 5,
  may: 5,
  jun: 6,
  juni: 6,
  june: 6,
  jul: 7,
  juli: 7,
  july: 7,
  agu: 8,
  agt: 8,
  agustus: 8,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oktober: 10,
  oct: 10,
  october: 10,
  nov: 11,
  nopember: 11,
  november: 11,
  des: 12,
  desember: 12,
  dec: 12,
  december: 12,
};

/**
 * A calendar date from 'YYYY-MM-DD', 'DD/MM/YYYY', 'DD-MM-YYYY', 'DD/MM/YY', '5 Sep 2026' (month
 * names in Indonesian or English) or an Excel serial number (days since 1899-12-30), or null.
 */
export function parseCellDate(cell: string): BusinessDate | null {
  const text = cleanCell(cell);
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(text);
  const named = /^(\d{1,2})[\s-]+([A-Za-z]+)\.?[\s,-]+(\d{4})$/.exec(text);
  const serial = /^(\d{5})(?:\.\d+)?$/.exec(text);
  let candidate: string | null = null;
  if (iso) candidate = `${iso[1]}-${iso[2]}-${iso[3]}`;
  else if (dmy) {
    const year = (dmy[3] as string).length === 2 ? `20${dmy[3]}` : dmy[3];
    candidate = `${year}-${String(dmy[2]).padStart(2, '0')}-${String(dmy[1]).padStart(2, '0')}`;
  } else if (named) {
    const month = MONTH_NAMES[(named[2] as string).toLowerCase()];
    if (month) {
      candidate = `${named[3]}-${String(month).padStart(2, '0')}-${String(named[1]).padStart(2, '0')}`;
    }
  } else if (serial) {
    const days = Number(serial[1]);
    // 30000 is 1982 and 70000 is 2091: only dates a store report can have
    if (days >= 30000 && days <= 70000) {
      candidate = new Date(Date.UTC(1899, 11, 30) + days * 86_400_000).toISOString().slice(0, 10);
    }
  }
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
  reason: 'missing_name' | 'bad_quantity' | 'net_negative';
};

/** What was set aside while reading, so the screen can say so instead of dropping rows silently. */
export type ReadSummary = {
  /** "TOTAL" and "JUMLAH" lines, which would count everything twice. */
  subtotalRows: number;
  /** Rows dated outside the chosen month. */
  outsideMonthRows: number;
  /** Rows with a negative quantity, netted against the sales of the same outlet and product. */
  returnRows: number;
  /** Months found in the date column, oldest first (only when a date column is mapped). */
  months: string[];
  /** Rows that took their outlet from the row above (fill down). */
  filledDown: number;
};

const SUBTOTAL = /^(sub\s*total|total|jumlah|grand\s*total|sum)\b/i;

/**
 * Data rows of the sheet under a mapping. `month` is 'YYYY-MM'; with a date column, rows of other
 * months are left out and counted. Total lines are skipped. Negative quantities are returns: they
 * are added to the sales of the same outlet and product (as written in the file), so a report that
 * lists sales and returns on separate lines gives the net figure.
 */
export function readRows(
  grid: ReadonlyArray<ReadonlyArray<string>>,
  mapping: ColumnMapping,
  month: string,
): { rows: ReportRow[]; issues: RowIssue[]; summary: ReadSummary } {
  const rows: ReportRow[] = [];
  const issues: RowIssue[] = [];
  const summary: ReadSummary = {
    subtotalRows: 0,
    outsideMonthRows: 0,
    returnRows: 0,
    months: [],
    filledDown: 0,
  };
  const months = new Set<string>();
  let currentOutlet = '';

  for (let index = mapping.headerRow + 1; index < grid.length; index++) {
    const cells = (grid[index] ?? []).map(cleanCell);
    const rowNo = index + 1;
    let rawOutlet = cells[mapping.outlet] ?? '';
    const rawProduct = cells[mapping.product] ?? '';
    const rawQty = cells[mapping.qty] ?? '';
    if (rawOutlet === '' && rawProduct === '' && rawQty === '') continue; // blank line
    if (SUBTOTAL.test(rawOutlet) || SUBTOTAL.test(rawProduct)) {
      summary.subtotalRows += 1;
      continue;
    }
    if (mapping.fillDownOutlet) {
      // a line with only an outlet name starts a group; the lines below take that name
      if (rawOutlet !== '' && rawProduct === '' && rawQty === '') {
        currentOutlet = rawOutlet;
        continue;
      }
      if (rawOutlet !== '') currentOutlet = rawOutlet;
      else if (currentOutlet !== '') {
        rawOutlet = currentOutlet;
        summary.filledDown += 1;
      }
    }
    if (rawOutlet === '' || rawProduct === '') {
      issues.push({ rowNo, reason: 'missing_name' });
      continue;
    }
    const qty = parseQuantity(rawQty);
    if ('error' in qty) {
      issues.push({ rowNo, reason: 'bad_quantity' });
      continue;
    }
    const rowDate = mapping.date !== null ? parseCellDate(cells[mapping.date] ?? '') : null;
    if (rowDate !== null) months.add(rowDate.slice(0, 7));
    if (rowDate !== null && !rowDate.startsWith(month)) {
      summary.outsideMonthRows += 1;
      continue;
    }
    if (qty.qty < 0) summary.returnRows += 1;
    rows.push({ rowNo, rawOutlet, rawProduct, qty: qty.qty, rowDate });
  }

  summary.months = [...months].sort();
  return { rows: netReturns(rows, issues), issues, summary };
}

/** Adds each return to the sales of its outlet and product: one row per pair that had a return. */
function netReturns(rows: ReportRow[], issues: RowIssue[]): ReportRow[] {
  const key = (r: ReportRow) => `${r.rawOutlet}\u0000${r.rawProduct}`;
  const withReturn = new Set(rows.filter((r) => r.qty < 0).map(key));
  if (withReturn.size === 0) return rows;

  const net = new Map<string, ReportRow>();
  const kept: ReportRow[] = [];
  for (const row of rows) {
    if (!withReturn.has(key(row))) {
      kept.push(row);
      continue;
    }
    const first = net.get(key(row));
    if (first) first.qty += row.qty;
    else net.set(key(row), { ...row });
  }
  for (const row of net.values()) {
    if (row.qty < 0) {
      // more returned than sold in this file: the report cannot support any claim
      issues.push({ rowNo: row.rowNo, reason: 'net_negative' });
      row.qty = 0;
    }
    kept.push(row);
  }
  return kept.sort((a, b) => a.rowNo - b.rowNo);
}
