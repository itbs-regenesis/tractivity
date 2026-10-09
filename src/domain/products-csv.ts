/**
 * Product CSV import format and validation (pure). Columns, header required, any order:
 *   sku_code, name, category, base_price            required
 *   variant_size, barcode, is_active, sort_order    optional
 * base_price is whole rupiah digits only ("85000"; "85.000" is rejected as ambiguous).
 * A 13 digit barcode must pass the EAN-13 check digit. The import is all or nothing: if any row
 * has an issue, nothing is written, and the issues explain every row.
 */
import { parseCsv } from './csv';
import { isValidEan13 } from './ean13';

export const PRODUCT_CSV_COLUMNS = [
  'sku_code',
  'name',
  'category',
  'variant_size',
  'barcode',
  'base_price',
  'is_active',
  'sort_order',
] as const;
const REQUIRED = ['sku_code', 'name', 'category', 'base_price'] as const;
export const MAX_IMPORT_ROWS = 2000;

export type ImportRow = {
  line: number;
  skuCode: string;
  name: string;
  category: string;
  variantSize: string | null;
  barcode: string | null;
  basePrice: number;
  isActive: boolean;
  sortOrder: number;
};

export type ImportIssueCode =
  | 'csv_malformed'
  | 'empty_file'
  | 'too_many_rows'
  | 'missing_column'
  | 'required'
  | 'bad_sku'
  | 'too_long'
  | 'bad_barcode'
  | 'bad_ean13'
  | 'bad_price'
  | 'bad_boolean'
  | 'bad_number'
  | 'duplicate_sku'
  | 'duplicate_barcode'
  /** Set by the import service, not the parser: the barcode already belongs to another SKU. */
  | 'barcode_taken';

export type ImportIssue = { line: number; field: string; code: ImportIssueCode; value?: string };

export type ParsedProductCsv = { rows: ImportRow[]; issues: ImportIssue[] };

const TRUE = new Set(['true', '1', 'ya', 'yes', 'y']);
const FALSE = new Set(['false', '0', 'tidak', 'no', 'n']);

export function parseProductCsv(text: string): ParsedProductCsv {
  let table: string[][];
  try {
    table = parseCsv(text);
  } catch {
    return { rows: [], issues: [{ line: 1, field: '', code: 'csv_malformed' }] };
  }
  const [header, ...body] = table;
  if (!header) return { rows: [], issues: [{ line: 1, field: '', code: 'empty_file' }] };

  const names = header.map((h) => h.trim().toLowerCase());
  const issues: ImportIssue[] = [];
  for (const column of REQUIRED) {
    if (!names.includes(column)) issues.push({ line: 1, field: column, code: 'missing_column' });
  }
  if (issues.length > 0) return { rows: [], issues };
  if (body.length > MAX_IMPORT_ROWS) {
    return { rows: [], issues: [{ line: 1, field: '', code: 'too_many_rows' }] };
  }

  const at = (cells: string[], column: string): string => {
    const index = names.indexOf(column);
    return index < 0 ? '' : (cells[index] ?? '').trim();
  };

  const rows: ImportRow[] = [];
  const seenSku = new Map<string, number>();
  const seenBarcode = new Map<string, number>();

  body.forEach((cells, i) => {
    const line = i + 2; // header is line 1
    const problem = (field: string, code: ImportIssueCode, value?: string) =>
      issues.push(value === undefined ? { line, field, code } : { line, field, code, value });
    const before = issues.length;

    const skuCode = at(cells, 'sku_code').toUpperCase();
    if (!skuCode) problem('sku_code', 'required');
    else if (!/^[A-Z0-9][A-Z0-9._-]{1,39}$/.test(skuCode)) problem('sku_code', 'bad_sku', skuCode);
    else if (seenSku.has(skuCode)) problem('sku_code', 'duplicate_sku', skuCode);

    const name = at(cells, 'name');
    if (!name) problem('name', 'required');
    else if (name.length > 120) problem('name', 'too_long', name.slice(0, 20));

    const category = at(cells, 'category');
    if (!category) problem('category', 'required');
    else if (category.length > 60) problem('category', 'too_long', category.slice(0, 20));

    const variantSize = at(cells, 'variant_size');
    if (variantSize.length > 30) problem('variant_size', 'too_long', variantSize.slice(0, 20));

    const barcode = at(cells, 'barcode');
    if (barcode) {
      if (!/^\d{8,14}$/.test(barcode)) problem('barcode', 'bad_barcode', barcode);
      else if (barcode.length === 13 && !isValidEan13(barcode))
        problem('barcode', 'bad_ean13', barcode);
      else if (seenBarcode.has(barcode)) problem('barcode', 'duplicate_barcode', barcode);
    }

    const priceText = at(cells, 'base_price');
    let basePrice = 0;
    if (!priceText) problem('base_price', 'required');
    else if (!/^\d{1,12}$/.test(priceText)) problem('base_price', 'bad_price', priceText);
    else basePrice = Number(priceText);

    const activeText = at(cells, 'is_active').toLowerCase();
    let isActive = true;
    if (activeText) {
      if (TRUE.has(activeText)) isActive = true;
      else if (FALSE.has(activeText)) isActive = false;
      else problem('is_active', 'bad_boolean', activeText);
    }

    const sortText = at(cells, 'sort_order');
    let sortOrder = (i + 1) * 10;
    if (sortText) {
      if (/^\d{1,6}$/.test(sortText)) sortOrder = Number(sortText);
      else problem('sort_order', 'bad_number', sortText);
    }

    if (issues.length === before) {
      seenSku.set(skuCode, line);
      if (barcode) seenBarcode.set(barcode, line);
      rows.push({
        line,
        skuCode,
        name,
        category,
        variantSize: variantSize || null,
        barcode: barcode || null,
        basePrice,
        isActive,
        sortOrder,
      });
    }
  });

  return { rows, issues };
}
