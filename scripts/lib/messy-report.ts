// Builds deliberately untidy Guardian reports from clean rows, to test the importer and to try it
// by hand (pnpm tsx --env-file=.env scripts/gen-guardian-sample.ts --messy). Everything here is
// made up. The mess is the kind real exports have: title lines above the header, total lines,
// Indonesian and English number formats, returns in brackets, no-break spaces and zero-width
// characters, dates written three ways, outlet names once per group, more than one sheet and more
// than one month.
import ExcelJS from 'exceljs';

export type CleanRow = { outlet: string; product: string; units: number };

const NBSP = ' ';
const ZERO_WIDTH = '​';

/** 1234 as "1.234" (Indonesian) or "1,234" (English). */
const grouped = (n: number, sep: '.' | ','): string =>
  String(n).replace(/\B(?=(\d{3})+(?!\d))/g, sep);

function lastDayOf(month: string): { y: number; m: number; d: number } {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5));
  return { y, m, d: new Date(Date.UTC(y, m, 0)).getUTCDate() };
}

/** Excel's serial number for a date (days since 1899-12-30). */
export const excelSerial = (y: number, m: number, d: number): number =>
  Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000);

/**
 * A CSV with: three lines of title, a blank line, the header on line 5, English and Indonesian
 * numbers, a return in brackets and one with a minus sign, total lines, a line of the previous
 * month, no-break spaces and a zero-width character in names, and dates as dd/mm/yyyy.
 */
export function messyCsv(month: string, rows: CleanRow[]): string {
  const { y, m, d } = lastDayOf(month);
  const dd = String(d).padStart(2, '0');
  const mm = String(m).padStart(2, '0');
  const prev = m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 };
  const lines: string[][] = [
    ['LAPORAN PENJUALAN PER TOKO'],
    ['PT Contoh Ritel Indonesia'],
    [`Periode ${mm}/${y}`],
    [],
    ['Nama Toko', 'Nama Produk', 'Qty Terjual', 'Tanggal'],
  ];
  rows.forEach((row, i) => {
    const outlet = i % 4 === 0 ? row.outlet.replace(' ', NBSP) : row.outlet;
    const product = i % 5 === 0 ? `${row.product}${ZERO_WIDTH}` : row.product;
    // big numbers use the thousands separator, the way two different systems write them
    const qty = row.units >= 1000 ? grouped(row.units, i % 2 === 0 ? '.' : ',') : String(row.units);
    lines.push([outlet, product, qty, `${dd}/${mm}/${y}`]);
  });
  const first = rows[0];
  if (first) {
    lines.push([first.outlet, first.product, '(2)', `${dd}/${mm}/${y}`]); // a return in brackets
    lines.push([first.outlet, first.product, '-1', `${dd}/${mm}/${y}`]); // and one with a sign
    lines.push([
      first.outlet,
      first.product,
      '3',
      `15/${String(prev.m).padStart(2, '0')}/${prev.y}`,
    ]);
  }
  lines.push([
    'TOTAL',
    '',
    grouped(
      rows.reduce((s, r) => s + r.units, 0),
      '.',
    ),
    '',
  ]);
  lines.push(['', 'JUMLAH', '999', '']);
  const quote = (cell: string) => `"${cell.replace(/"/g, '""')}"`;
  return `${lines.map((cells) => cells.map(quote).join(';')).join('\r\n')}\r\n`;
}

/**
 * A workbook with three sheets (a cover, the data, notes), the data sheet holding the outlet name
 * once per group in merged cells, dates as Excel serial numbers, and a subtotal after each group.
 */
export async function messyXlsx(month: string, rows: CleanRow[]): Promise<Uint8Array> {
  const { y, m, d } = lastDayOf(month);
  const serial = excelSerial(y, m, d);
  const workbook = new ExcelJS.Workbook();
  const cover = workbook.addWorksheet('Sampul');
  cover.addRow(['Laporan bulanan Guardian']);
  cover.addRow(['Lihat lembar Data']);

  const data = workbook.addWorksheet('Data');
  data.addRow(['Rekap penjualan']);
  data.addRow(['Toko', 'Produk', 'Qty', 'Tgl']);
  const groups = new Map<string, CleanRow[]>();
  for (const row of rows) groups.set(row.outlet, [...(groups.get(row.outlet) ?? []), row]);
  for (const [outlet, list] of groups) {
    const start = data.rowCount + 1;
    for (const row of list) data.addRow([outlet, row.product, row.units, serial]);
    if (list.length > 1) data.mergeCells(start, 1, start + list.length - 1, 1);
    data.addRow(['Subtotal', '', list.reduce((s, r) => s + r.units, 0), '']);
  }
  const notes = workbook.addWorksheet('Catatan');
  notes.addRow(['Retur dicatat sebagai angka negatif']);
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

/** Products down the side, outlets across the top: a layout the importer says it cannot read. */
export async function pivotXlsx(rows: CleanRow[]): Promise<Uint8Array> {
  const outlets = [...new Set(rows.map((r) => r.outlet))];
  const products = [...new Set(rows.map((r) => r.product))];
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Pivot');
  sheet.addRow(['Produk', ...outlets]);
  for (const product of products) {
    sheet.addRow([
      product,
      ...outlets.map((outlet) =>
        rows
          .filter((r) => r.outlet === outlet && r.product === product)
          .reduce((s, r) => s + r.units, 0),
      ),
    ]);
  }
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}
