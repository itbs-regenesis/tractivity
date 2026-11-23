import ExcelJS from 'exceljs';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// this file uploads several reports; the limit reads this when it loads
vi.hoisted(() => {
  process.env.RATE_LIMIT_FACTOR = '1000';
});

import { ROUTES } from '../../src/server/http/registry';
import { APP_URL, call, configureApi, freshIp, makeUser, sessionCookie } from './api-helpers';
import { openConnections } from './helpers';

const { appDb: db } = openConnections();
beforeAll(configureApi);

async function upload(cookie: string, month: string, fileName: string, bytes: Uint8Array) {
  const route = ROUTES.find((r) => r.spec.method === 'POST' && r.spec.path === '/guardian/reports');
  const response = await route?.handler(
    new Request(`${APP_URL}/api/v1/guardian/reports?month=${month}`, {
      method: 'POST',
      headers: {
        cookie,
        origin: APP_URL,
        host: 'app.test',
        'x-requested-with': 'tractivity',
        'x-forwarded-for': freshIp(),
        'content-type': 'application/octet-stream',
        'x-file-name': encodeURIComponent(fileName),
      },
      body: bytes as BodyInit,
    }),
    { params: Promise.resolve({}) },
  );
  return { status: response?.status as number, body: await response?.json() };
}

const manager = async () => sessionCookie(db, await makeUser(db, { role: 'MANAGER' }));
const text = (s: string) => new TextEncoder().encode(s);
const MAPPING = { headerRow: 0, outlet: 0, product: 1, qty: 2, date: 3 };

const CSV = [
  'Nama Toko;Nama Produk;Qty Terjual;Tanggal',
  'GUARD TOKO SATU;SERUM A;5;05/09/2026',
  'GUARD TOKO SATU;SERUM B;7;06/09/2026',
].join('\r\n');

describe('a Guardian report that gives no usable line says what was looked for (R5)', () => {
  it('names the months found when the chosen month is not in the file', async () => {
    const cookie = await manager();
    const up = await upload(cookie, '2026-11', 'laporan.csv', text(CSV));
    expect(up.status).toBe(201);
    const mapped = await call('PUT', '/guardian/reports/{id}/mapping', {
      cookie,
      params: { id: up.body.report.id },
      body: { mapping: MAPPING },
    });
    expect(mapped.status).toBe(422);
    expect(mapped.body.code).toBe('GUARDIAN_NO_ROWS');
    expect(mapped.body.details).toMatchObject({
      month: '2026-11',
      headerLine: 1,
      lines: 2,
      monthsFound: ['2026-09'],
      outsideMonth: 2,
      hasDateColumn: true,
    });
  });

  it('works for the right month, and the same file is accepted as UTF-16 text and as XLSX', async () => {
    const cookie = await manager();
    const variants: Array<[string, Uint8Array]> = [
      ['semicolon.csv', text(CSV)],
      [
        'unicode.csv',
        new Uint8Array(
          Buffer.concat([
            Buffer.from([0xff, 0xfe]),
            Buffer.from(CSV.replaceAll(';', '\t'), 'utf16le'),
          ]),
        ),
      ],
    ];
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet('Data');
    sheet.addRow(['Nama Toko', 'Nama Produk', 'Qty Terjual', 'Tanggal']);
    sheet.addRow(['GUARD TOKO SATU', 'SERUM A', 5, new Date(Date.UTC(2026, 8, 5))]);
    sheet.addRow(['GUARD TOKO SATU', 'SERUM B', '7', 46271]);
    variants.push(['laporan.xlsx', new Uint8Array((await book.xlsx.writeBuffer()) as ArrayBuffer)]);

    for (const [name, bytes] of variants) {
      const up = await upload(cookie, '2026-09', name, bytes);
      expect(up.status, name).toBe(201);
      expect(up.body.suggestionComplete, name).toBe(true);
      const mapped = await call('PUT', '/guardian/reports/{id}/mapping', {
        cookie,
        params: { id: up.body.report.id },
        body: { mapping: up.body.suggestion },
      });
      expect(mapped.status, `${name}: ${JSON.stringify(mapped.body)}`).toBe(200);
      expect(mapped.body.rowCount, name).toBe(2);
    }
  });

  it('names a line whose date cannot be read instead of dropping the file', async () => {
    const cookie = await manager();
    const csv = `${CSV}\r\nGUARD TOKO SATU;SERUM C;3;kemarin sore`;
    const up = await upload(cookie, '2026-09', 'laporan.csv', text(csv));
    const mapped = await call('PUT', '/guardian/reports/{id}/mapping', {
      cookie,
      params: { id: up.body.report.id },
      body: { mapping: MAPPING },
    });
    expect(mapped.status).toBe(200);
    expect(mapped.body.rowCount).toBe(2);
    expect(mapped.body.issues).toEqual([{ rowNo: 4, reason: 'bad_date' }]);
  });

  it('tells apart an old .xls, an empty file and a workbook that is not one', async () => {
    const cookie = await manager();
    const old = await upload(
      cookie,
      '2026-09',
      'laporan.xls',
      Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0]),
    );
    expect([old.status, old.body.code, old.body.details.reason]).toEqual([
      415,
      'FILE_TYPE_UNSUPPORTED',
      'xls_old_format',
    ]);
    const fake = await upload(cookie, '2026-09', 'laporan.xlsx', text('bukan zip'));
    expect(fake.body.details.reason).toBe('xlsx_not_a_workbook');
    const none = await upload(cookie, '2026-09', 'laporan.csv', new Uint8Array());
    expect(none.body.details.reason).toBe('empty');
  });
});
