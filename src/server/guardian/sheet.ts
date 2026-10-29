import ExcelJS from 'exceljs';
import { detectDelimiter, parseCsv } from '@/domain/csv';
import { AppError } from '@/domain/errors';
import { cleanCell } from '@/domain/guardian/grid';
import { assertSafeZip } from './zip-guard';

/** Upload limit for a Guardian report (spec: size and type limits on imports). */
export const MAX_UPLOAD_BYTES = 5_000_000;
const MAX_ROWS = 100_000;
const MAX_COLUMNS = 100;
/** Rows times columns of what is kept. A real report is a few thousand cells. */
const MAX_CELLS = 1_000_000;
/** The longest text a cell may hold. Outlet and product names are far shorter. */
const MAX_CELL_CHARS = 1_000;

type CellValue = ExcelJS.CellValue;

/** The text a spreadsheet cell shows, with dates as YYYY-MM-DD and formulas as their result. */
export function cellText(value: CellValue): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'string') return value.trim();
  if ('richText' in value)
    return value.richText
      .map((part) => part.text)
      .join('')
      .trim();
  if ('result' in value) return cellText(value.result as CellValue);
  if ('text' in value) return String(value.text).trim();
  return '';
}

function fileKind(fileName: string, bytes: Uint8Array): 'csv' | 'xlsx' {
  const extension = fileName.toLowerCase().split('.').pop() ?? '';
  const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (extension === 'xlsx') {
    // an .xlsx is a zip archive: it starts with "PK"
    if (!zipped) throw new AppError('FILE_TYPE_UNSUPPORTED');
    return 'xlsx';
  }
  if (extension === 'csv') {
    // a zip or an old binary workbook renamed .csv is not text
    if (zipped || bytes.subarray(0, 512).includes(0)) throw new AppError('FILE_TYPE_UNSUPPORTED');
    return 'csv';
  }
  throw new AppError('FILE_TYPE_UNSUPPORTED');
}

export type Workbook = {
  grid: string[][];
  /** Sheets of a workbook, in file order (none for a CSV). */
  sheets: string[];
  /** The sheet the grid comes from. */
  sheet: string | null;
};

/** Reads a CSV or XLSX upload into a grid of text cells. Never trusts the file name alone. */
export async function readSheet(
  bytes: Uint8Array,
  fileName: string,
  sheetName?: string,
): Promise<string[][]> {
  return (await readWorkbook(bytes, fileName, sheetName)).grid;
}

/**
 * Like readSheet, but also says which sheets the workbook has. The sheet is the one asked for, or
 * else the one with the most rows (a workbook often starts with a cover or notes sheet).
 */
export async function readWorkbook(
  bytes: Uint8Array,
  fileName: string,
  sheetName?: string,
): Promise<Workbook> {
  if (bytes.length === 0) throw new AppError('FILE_UNREADABLE', { reason: 'empty' });
  const kind = fileKind(fileName, bytes);

  let grid: string[][];
  let sheets: string[] = [];
  let chosen: string | null = null;
  if (kind === 'csv') {
    const text = new TextDecoder('utf-8').decode(bytes);
    try {
      grid = parseCsv(text, detectDelimiter(text));
    } catch {
      throw new AppError('FILE_UNREADABLE', { reason: 'csv_malformed' });
    }
  } else {
    assertSafeZip(bytes);
    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(Buffer.from(bytes) as unknown as ExcelJS.Buffer);
    } catch {
      throw new AppError('FILE_UNREADABLE', { reason: 'xlsx_unreadable' });
    }
    sheets = workbook.worksheets.map((w) => w.name);
    const sheet = sheetName
      ? workbook.worksheets.find((w) => w.name === sheetName)
      : [...workbook.worksheets].sort((a, b) => b.actualRowCount - a.actualRowCount)[0];
    if (!sheet) throw new AppError('FILE_UNREADABLE', { reason: 'no_sheet' });
    chosen = sheet.name;
    const columns = Math.min(sheet.columnCount, MAX_COLUMNS);
    grid = [];
    sheet.eachRow({ includeEmpty: true }, (row, rowNumber) => {
      if (rowNumber > MAX_ROWS + 1) return;
      const cells: string[] = [];
      for (let c = 1; c <= columns; c++) cells.push(cellText(row.getCell(c).value));
      grid.push(cells);
    });
    grid = grid.filter((cells) => cells.some((c) => c !== ''));
  }
  if (grid.length === 0) throw new AppError('FILE_UNREADABLE', { reason: 'no_rows' });
  if (grid.length > MAX_ROWS) throw new AppError('FILE_UNREADABLE', { reason: 'too_many_rows' });
  const kept = grid.map((cells) => cells.slice(0, MAX_COLUMNS).map(cleanCell));
  let cellCount = 0;
  for (const cells of kept) {
    cellCount += cells.length;
    if (cellCount > MAX_CELLS) throw new AppError('FILE_UNREADABLE', { reason: 'too_many_cells' });
    for (const cell of cells) {
      if (cell.length > MAX_CELL_CHARS) {
        throw new AppError('FILE_UNREADABLE', { reason: 'cell_too_long' });
      }
    }
  }
  return { grid: kept, sheets, sheet: chosen };
}
