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

/** Extensions read as delimited text. A .txt or .tsv from Excel ("Text (Tab delimited)") is the same thing. */
const TEXT_EXTENSIONS = new Set(['csv', 'txt', 'tsv']);

function fileKind(fileName: string, bytes: Uint8Array): 'csv' | 'xlsx' {
  const extension = fileName.toLowerCase().split('.').pop() ?? '';
  const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (extension === 'xlsx') {
    // an .xlsx is a zip archive: it starts with "PK"
    if (!zipped) throw new AppError('FILE_TYPE_UNSUPPORTED', { reason: 'xlsx_not_a_workbook' });
    return 'xlsx';
  }
  if (extension === 'xls')
    throw new AppError('FILE_TYPE_UNSUPPORTED', { reason: 'xls_old_format' });
  if (TEXT_EXTENSIONS.has(extension)) {
    // a zip or an old binary workbook renamed .csv is not text
    if (zipped) throw new AppError('FILE_TYPE_UNSUPPORTED', { reason: 'zip_renamed_csv' });
    const oldWorkbook = bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11;
    if (oldWorkbook) throw new AppError('FILE_TYPE_UNSUPPORTED', { reason: 'xls_old_format' });
    return 'csv';
  }
  throw new AppError('FILE_TYPE_UNSUPPORTED');
}

/**
 * The text of a delimited file, whatever Excel or another program saved it as: UTF-8 (with or
 * without a byte order mark), UTF-16 with a byte order mark ("Unicode text"), or, when the bytes
 * are not valid UTF-8, Windows 1252 (the "CSV (Comma delimited)" of Excel on a Windows with an
 * Indonesian or English locale).
 */
export function decodeText(bytes: Uint8Array): { text: string; encoding: string } {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { text: new TextDecoder('utf-16le').decode(bytes.subarray(2)), encoding: 'utf-16le' };
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { text: new TextDecoder('utf-16be').decode(bytes.subarray(2)), encoding: 'utf-16be' };
  }
  if (bytes.subarray(0, 512).includes(0)) {
    throw new AppError('FILE_TYPE_UNSUPPORTED', { reason: 'binary_not_text' });
  }
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes), encoding: 'windows-1252' };
  }
}

/** Lines of a text, whatever ends them, without the byte order mark. */
function splitLines(text: string): string[] {
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  return clean
    .split(String.fromCharCode(10))
    .map((line) => line.split(String.fromCharCode(13)).join(''));
}

/**
 * Splits text into cells. A strict parse first; if a quote is left open somewhere (a title line
 * with a stray quote), the whole file is not lost: it is read again line by line with quotes taken
 * literally, so only the cells of the broken line look odd.
 */
function parseDelimited(text: string): string[][] {
  const delimiter = detectDelimiter(text);
  try {
    return parseCsv(text, delimiter);
  } catch {
    const lines = splitLines(text);
    return lines
      .filter((line) => line.trim() !== '')
      .map((line) => line.split(delimiter).map((cell) => cell.replace(/^"|"$/g, '')));
  }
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
    grid = parseDelimited(decodeText(bytes).text);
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
