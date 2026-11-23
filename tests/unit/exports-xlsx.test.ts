import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { type Table, toXlsx } from '@/server/services/exports';

const load = async (bytes: Uint8Array) => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes as never);
  return workbook;
};

describe('Excel export', () => {
  const table: Table = {
    name: 'Log penjualan',
    headers: ['Tanggal', 'BA', 'Qty'],
    rows: [
      ['2026-10-01', 'Siti', 3],
      ['2026-10-02', '=HYPERLINK("http://x")', -5],
      ['2026-10-03', null, 0],
    ],
  };

  it('writes the header in bold, then every row, with a frozen header and a named sheet', async () => {
    const workbook = await load(await toXlsx(table));
    const sheet = workbook.getWorksheet('Log penjualan');
    expect(sheet).toBeTruthy();
    expect(sheet?.getRow(1).values).toEqual([undefined, 'Tanggal', 'BA', 'Qty']);
    expect(sheet?.getRow(1).font?.bold).toBe(true);
    expect(sheet?.rowCount).toBe(4);
    expect(sheet?.getRow(2).values).toEqual([undefined, '2026-10-01', 'Siti', 3]);
    expect(sheet?.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
  });

  it('keeps numbers as numbers and makes text that looks like a formula plain text', async () => {
    const sheet = (await load(await toXlsx(table))).getWorksheet('Log penjualan');
    expect(sheet?.getCell('C3').value).toBe(-5);
    expect(sheet?.getCell('B3').value).toBe('\'=HYPERLINK("http://x")');
    expect(sheet?.getCell('B4').value).toBeNull();
  });

  it('a year of sales (60 000 rows) comes out whole, without holding a workbook in memory', async () => {
    const big: Table = {
      name: 'Besar',
      headers: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
      rows: Array.from({ length: 60_000 }, (_, i) => [
        '2026-10-01',
        '2026-10-01T04:00:00.000Z',
        `DA ${i % 10}`,
        `Outlet ${i % 25}`,
        `Produk ${i % 31}`,
        (i % 5) + 1,
        'Aktif',
        null,
      ]),
    };
    const before = process.memoryUsage().heapUsed;
    const bytes = await toXlsx(big);
    const grew = (process.memoryUsage().heapUsed - before) / 1_048_576;
    expect(bytes.length).toBeGreaterThan(100_000);
    expect(grew, `heap grew ${grew.toFixed(0)} MB`).toBeLessThan(120);
    const sheet = (await load(bytes)).getWorksheet('Besar');
    expect(sheet?.rowCount).toBe(60_001);
  }, 60_000);
});
