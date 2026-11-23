import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { readRows, suggestMapping } from '../../src/domain/guardian/grid';
import { readWorkbook } from '../../src/server/guardian/sheet';

/**
 * R5: the Guardian report must be readable in every shape a real export can come in. Each case
 * builds the same three data lines in a different dress and checks that the parser finds the header,
 * maps the columns and reads exactly those lines.
 */
const DATA = [
  ['GUARD MALL CENTRAL PARK', 'AGE ABSOLU SERUM B', '1.234', '05/09/2026'],
  ['GUARD MALL CENTRAL PARK', 'CICA DAILY SERUM B', '7', '06/09/2026'],
  ['GUARD GRAND INDONESIA', 'HYSEAC SERUM B', '12', '07/09/2026'],
];
const HEADER = ['Nama Toko', 'Nama Produk', 'Qty Terjual', 'Tanggal'];

const encode = (text: string) => new TextEncoder().encode(text);
const csv = (rows: string[][], delimiter = ',') =>
  rows.map((r) => r.map((c) => `"${c}"`).join(delimiter)).join('\r\n');

async function check(bytes: Uint8Array, name: string) {
  const book = await readWorkbook(bytes, name);
  const suggestion = suggestMapping(book.grid);
  expect(suggestion.complete, `${name}: header found`).toBe(true);
  const read = readRows(book.grid, suggestion.mapping, '2026-09');
  expect(read.issues, `${name}: no row problems`).toEqual([]);
  expect(read.rows.map((r) => [r.rawOutlet, r.rawProduct, r.qty])).toEqual([
    ['GUARD MALL CENTRAL PARK', 'AGE ABSOLU SERUM B', 1234],
    ['GUARD MALL CENTRAL PARK', 'CICA DAILY SERUM B', 7],
    ['GUARD GRAND INDONESIA', 'HYSEAC SERUM B', 12],
  ]);
}

describe('CSV in every dress', () => {
  it('UTF-8 without a byte order mark, comma separated', async () => {
    await check(encode(csv([HEADER, ...DATA])), 'a.csv');
  });
  it('UTF-8 with a byte order mark', async () => {
    await check(encode(`﻿${csv([HEADER, ...DATA])}`), 'a.csv');
  });
  it('semicolon and tab delimiters', async () => {
    await check(encode(csv([HEADER, ...DATA], ';')), 'a.csv');
    await check(encode(csv([HEADER, ...DATA], '\t')), 'a.csv');
  });
  it('Windows 1252 text with accented letters', async () => {
    const accented = DATA.map((r) => [r[0]?.replace('MALL', 'MÄLL') as string, ...r.slice(1)]);
    const bytes = Uint8Array.from(Buffer.from(csv([HEADER, ...accented]), 'latin1'));
    const book = await readWorkbook(bytes, 'a.csv');
    expect(book.grid[1]?.[0]).toContain('MÄLL');
    expect(suggestMapping(book.grid).complete).toBe(true);
  });
  it('UTF-16 little endian and big endian with a byte order mark (Excel "Unicode text")', async () => {
    const text = csv([HEADER, ...DATA], '\t');
    const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
    await check(new Uint8Array(le), 'a.csv');
    const be = Buffer.from(text, 'utf16le');
    be.swap16();
    await check(new Uint8Array(Buffer.concat([Buffer.from([0xfe, 0xff]), be])), 'a.csv');
  });
  it('a title block above the header, blank lines, extra empty columns and a total line', async () => {
    const rows = [
      ['LAPORAN PENJUALAN PER TOKO', '', '', '', '', ''],
      ['PT Contoh Ritel', '', '', '', '', ''],
      ['Periode 09/2026', '', '', '', '', ''],
      ['', '', '', '', '', ''],
      ['', ...HEADER, ''],
      ...DATA.map((r) => ['', ...r, '']),
      ['', 'TOTAL', '', '1.253', '', ''],
    ];
    await check(encode(csv(rows)), 'a.csv');
  });
  it('a header spelled in other case with extra blanks and a different order', async () => {
    const rows = [
      ['  TANGGAL ', ' qty  terjual', 'NAMA   produk', ' nama TOKO '],
      ...DATA.map((r) => [r[3], r[2], r[1], r[0]] as string[]),
    ];
    await check(encode(csv(rows)), 'a.csv');
  });
  it('an unbalanced quote in a title line does not stop the whole file', async () => {
    const text = `"Laporan "Khusus" Guardian\r\n${csv([HEADER, ...DATA])}`;
    await check(encode(text), 'a.csv');
  });
});

async function workbook(build: (sheet: ExcelJS.Worksheet, book: ExcelJS.Workbook) => void) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Laporan');
  build(sheet, book);
  return new Uint8Array((await book.xlsx.writeBuffer()) as ArrayBuffer);
}

describe('XLSX in every dress', () => {
  it('plain: text quantities, dates as text', async () => {
    const bytes = await workbook((s) => {
      s.addRow(HEADER);
      for (const r of DATA) s.addRow(r);
    });
    await check(bytes, 'a.xlsx');
  });

  it('numbers stored as text and real numbers, dates as Excel date cells and as serial numbers', async () => {
    const bytes = await workbook((s) => {
      s.addRow(HEADER);
      s.addRow([
        'GUARD MALL CENTRAL PARK',
        'AGE ABSOLU SERUM B',
        1234,
        new Date(Date.UTC(2026, 8, 5)),
      ]);
      s.addRow(['GUARD MALL CENTRAL PARK', 'CICA DAILY SERUM B', '7', 46271]); // 2026-09-06
      s.addRow(['GUARD GRAND INDONESIA', 'HYSEAC SERUM B', 12, '07/09/2026']);
    });
    await check(bytes, 'a.xlsx');
  });

  it('a title block, merged title cells, empty columns, a formula total row and a cover sheet first', async () => {
    const book = new ExcelJS.Workbook();
    const cover = book.addWorksheet('Cover');
    cover.addRow(['Laporan bulanan Guardian']);
    const sheet = book.addWorksheet('Data');
    sheet.addRow(['LAPORAN PENJUALAN PER TOKO']);
    sheet.mergeCells('A1:E1');
    sheet.addRow(['PT Contoh Ritel Indonesia']);
    sheet.addRow([]);
    sheet.addRow(['', ...HEADER]);
    for (const r of DATA) sheet.addRow(['', ...r]);
    sheet.addRow(['', 'TOTAL', '', { formula: 'SUM(D5:D7)', result: 1253 }, '']);
    const bytes = new Uint8Array((await book.xlsx.writeBuffer()) as ArrayBuffer);
    const read = await readWorkbook(bytes, 'a.xlsx');
    expect(read.sheet).toBe('Data');
    expect(read.sheets).toEqual(['Cover', 'Data']);
    await check(bytes, 'a.xlsx');
  });

  it('rich text cells and header cells with trailing blanks', async () => {
    const bytes = await workbook((s) => {
      s.addRow(['Nama Toko  ', ' Nama Produk', 'QTY TERJUAL', 'Tanggal ']);
      s.addRow([
        { richText: [{ text: 'GUARD MALL ' }, { text: 'CENTRAL PARK' }] },
        'AGE ABSOLU SERUM B',
        '1.234',
        '05/09/2026',
      ]);
      s.addRow(['GUARD MALL CENTRAL PARK', 'CICA DAILY SERUM B', 7, '06/09/2026']);
      s.addRow(['GUARD GRAND INDONESIA', 'HYSEAC SERUM B', 12, '07/09/2026']);
    });
    await check(bytes, 'a.xlsx');
  });
});

describe('what the person is told when the file cannot be used', () => {
  it('says "empty" for an empty file and "no_rows" for a sheet with nothing in it', async () => {
    await expect(readWorkbook(new Uint8Array(), 'a.csv')).rejects.toMatchObject({
      code: 'FILE_UNREADABLE',
      details: { reason: 'empty' },
    });
    const bytes = await workbook(() => undefined);
    await expect(readWorkbook(bytes, 'a.xlsx')).rejects.toMatchObject({
      code: 'FILE_UNREADABLE',
      details: { reason: 'no_rows' },
    });
  });
});
