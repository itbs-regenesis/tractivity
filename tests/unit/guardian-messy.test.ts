import { describe, expect, it } from 'vitest';
import { looksLikePivot, readRows, suggestMapping } from '@/domain/guardian/grid';
import { readWorkbook } from '@/server/guardian/sheet';
import {
  type CleanRow,
  excelSerial,
  messyCsv,
  messyXlsx,
  pivotXlsx,
} from '../../scripts/lib/messy-report';

const MONTH = '2026-09';
const rows: CleanRow[] = [
  { outlet: 'GUARDIAN PLAZA SENAYAN', product: 'AGE ABSOLU SERUM B', units: 1500 },
  { outlet: 'GUARDIAN PLAZA SENAYAN', product: 'HYSEAC SERUM B', units: 12 },
  { outlet: 'GUARDIAN TENDEAN', product: 'AGE ABSOLU SERUM B', units: 2500 },
  { outlet: 'GUARDIAN TENDEAN', product: 'MICELLAR WATER NDS 250ML', units: 7 },
  { outlet: 'GUARDIAN GRAND INDONESIA', product: 'EAU THERMALE SP 50ML', units: 30 },
];

describe('a messy CSV', () => {
  it('is read through to the right figures, and what was set aside is counted', async () => {
    const bytes = new TextEncoder().encode(messyCsv(MONTH, rows));
    const { grid, sheets } = await readWorkbook(bytes, 'laporan-berantakan.csv');
    expect(sheets).toEqual([]);

    // the header sits under three title lines (the blank line is dropped by the CSV reader)
    const { mapping, complete } = suggestMapping(grid);
    expect(complete).toBe(true);
    expect(mapping.headerRow).toBe(3);
    expect(mapping.date).toBe(3);

    const read = readRows(grid, mapping, MONTH);
    const qty = (outlet: string, product: string) =>
      read.rows.find((r) => r.rawOutlet === outlet && r.rawProduct === product)?.qty;

    // 1.500 in Indonesian notation, 2,500 in English notation
    expect(qty('GUARDIAN TENDEAN', 'AGE ABSOLU SERUM B')).toBe(2500);
    // 1500 sold, 2 returned in brackets and 1 returned with a minus sign: 1497, one row
    expect(qty('GUARDIAN PLAZA SENAYAN', 'AGE ABSOLU SERUM B')).toBe(1497);
    expect(read.summary.returnRows).toBe(2);
    // no-break space and zero-width character did not split a name in two
    expect(new Set(read.rows.map((r) => r.rawOutlet)).size).toBe(3);
    expect(read.rows.every((r) => !r.rawProduct.includes('​'))).toBe(true);
    // TOTAL and JUMLAH lines are not counted, the line of the previous month is set aside
    expect(read.summary.subtotalRows).toBe(2);
    expect(read.summary.outsideMonthRows).toBe(1);
    expect(read.summary.months).toEqual(['2026-08', '2026-09']);
    expect(read.issues).toEqual([]);
  });
});

describe('a messy workbook', () => {
  it('lists the sheets, reads the one with the data, and can read another on request', async () => {
    const bytes = await messyXlsx(MONTH, rows);
    const book = await readWorkbook(bytes, 'laporan.xlsx');
    expect(book.sheets).toEqual(['Sampul', 'Data', 'Catatan']);
    expect(book.sheet).toBe('Data');

    const cover = await readWorkbook(bytes, 'laporan.xlsx', 'Sampul');
    expect(cover.sheet).toBe('Sampul');
    expect(cover.grid[0]?.[0]).toBe('Laporan bulanan Guardian');
    expect(suggestMapping(cover.grid).complete).toBe(false);

    // a sheet that is not there is an error, not a silent other sheet
    await expect(readWorkbook(bytes, 'laporan.xlsx', 'Tidak ada')).rejects.toMatchObject({
      code: 'FILE_UNREADABLE',
    });
  });

  it('has the outlet once per merged group, dates as serial numbers and subtotals to skip', async () => {
    const { grid } = await readWorkbook(await messyXlsx(MONTH, rows), 'laporan.xlsx');
    const { mapping, complete } = suggestMapping(grid);
    expect(complete).toBe(true);
    expect(mapping.headerRow).toBe(1);

    const read = readRows(grid, mapping, MONTH);
    expect(read.rows).toHaveLength(rows.length);
    expect(read.summary.subtotalRows).toBe(3);
    expect(read.rows.map((r) => r.rawOutlet).sort()).toEqual(rows.map((r) => r.outlet).sort());
    expect(read.rows.every((r) => r.rowDate?.startsWith(MONTH))).toBe(true);
    expect(excelSerial(2026, 9, 30)).toBe(46295);
  });
});

describe('a pivot table', () => {
  it('is recognised and not mistaken for a normal report', async () => {
    const pivot = await readWorkbook(await pivotXlsx(rows), 'pivot.xlsx');
    expect(looksLikePivot(pivot.grid)).toBe(true);

    const normal = await readWorkbook(new TextEncoder().encode(messyCsv(MONTH, rows)), 'a.csv');
    expect(looksLikePivot(normal.grid)).toBe(false);
    const book = await readWorkbook(await messyXlsx(MONTH, rows), 'a.xlsx');
    expect(looksLikePivot(book.grid)).toBe(false);
  });
});
