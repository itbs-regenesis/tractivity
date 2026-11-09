import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { type Table, toXlsx, toXlsxBook } from '@/server/services/exports';

// The standard look of every Excel download (D119): a styled, frozen, filterable header, number
// formats by column, and an Info sheet that says who made the file, when, and for which period.

const sales: Table = {
  name: 'Log penjualan',
  headers: ['Tanggal kerja', 'BA', 'Unit', 'Rata-rata'],
  rows: [
    ['2026-11-02', 'Nino', 12, 1.5],
    ['2026-11-03', 'Desi', 1200, 2],
  ],
};
const traffic: Table = {
  name: 'Data traffic',
  headers: ['Tanggal kerja', 'Datang'],
  rows: [['2026-11-02', 40]],
};
const info = {
  generatedAt: new Date('2026-11-09T06:30:00Z'),
  generatedBy: 'Ari Sulistianti (Manager)',
  from: '2026-11-01',
  to: '2026-11-09',
};

async function load(bytes: Uint8Array): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(bytes) as never);
  return workbook;
}

const cellText = (sheet: ExcelJS.Worksheet, row: number, column: number): string =>
  String(sheet.getRow(row).getCell(column).value ?? '');

describe('the standard Excel file', () => {
  it('styles the header: brand fill, dark ink, frozen, with a filter on every column', async () => {
    const book = await load(await toXlsx(sales, info));
    const sheet = book.worksheets[0] as ExcelJS.Worksheet;
    const head = sheet.getRow(1).getCell(1);
    expect(head.font?.bold).toBe(true);
    expect(head.fill).toMatchObject({ type: 'pattern', fgColor: { argb: 'FF17A57F' } });
    expect(head.font?.color?.argb).toBe('FF04231B');
    expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
    // read back from the file, the filter is its range: every column of the header row
    expect(sheet.autoFilter).toBe('A1:D1');
  });

  it('formats numbers by column: whole numbers with thousands, fractions with one decimal', async () => {
    const book = await load(await toXlsx(sales, info));
    const sheet = book.worksheets[0] as ExcelJS.Worksheet;
    expect(sheet.getRow(2).getCell(3).numFmt).toBe('#,##0');
    expect(sheet.getRow(2).getCell(4).numFmt).toBe('#,##0.0');
    // text stays text: a date is a label, not a number
    expect(typeof sheet.getRow(2).getCell(1).value).toBe('string');
  });

  it('keeps the data first and puts the Info sheet last in a single file', async () => {
    const book = await load(await toXlsx(sales, info));
    expect(book.worksheets.map((s) => s.name)).toEqual(['Log penjualan', 'Info']);
    const sheet = book.getWorksheet('Info') as ExcelJS.Worksheet;
    const text: string[] = [];
    sheet.eachRow((row) =>
      text.push(row.values ? String((row.values as unknown[]).slice(1).join(' | ')) : ''),
    );
    const all = text.join('\n');
    expect(all).toContain('Tractivity');
    expect(all).toContain('Regenesis Retail Productivity Tracker');
    expect(all).toContain('Ari Sulistianti (Manager)');
    expect(all).toContain('2026-11-09 13:30:00 WIB'); // 06:30 UTC is 13:30 in Jakarta
    expect(all).toContain('2026-11-01 sampai 2026-11-09');
    expect(all).toContain('Log penjualan | 2');
  });

  it('puts the Info sheet first in the whole workbook, listing every sheet with its rows', async () => {
    const book = await load(await toXlsxBook([sales, traffic], info));
    expect(book.worksheets.map((s) => s.name)).toEqual(['Info', 'Log penjualan', 'Data traffic']);
    const sheet = book.getWorksheet('Info') as ExcelJS.Worksheet;
    const lines: string[] = [];
    sheet.eachRow((row) => lines.push(String((row.values as unknown[]).slice(1).join(' | '))));
    expect(lines).toContain('Log penjualan | 2');
    expect(lines).toContain('Data traffic | 1');
  });

  it('leaves the Info sheet out of a file made without it, and omits the period of whole data', async () => {
    const plain = await load(await toXlsx(sales));
    expect(plain.worksheets.map((s) => s.name)).toEqual(['Log penjualan']);

    const whole = await load(
      await toXlsx(sales, { generatedAt: info.generatedAt, generatedBy: info.generatedBy }),
    );
    const sheet = whole.getWorksheet('Info') as ExcelJS.Worksheet;
    const labels: string[] = [];
    sheet.eachRow((row) => labels.push(cellText(sheet, row.number, 1)));
    expect(labels).not.toContain('Periode data');
    expect(labels).toContain('Dibuat oleh');
  });

  it('records the maker in the file properties', async () => {
    const book = await load(await toXlsx(sales, info));
    expect(book.creator).toBe('Tractivity');
  });
});
