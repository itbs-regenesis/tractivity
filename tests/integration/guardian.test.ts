import { and, eq } from 'drizzle-orm';
import ExcelJS from 'exceljs';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// this file uploads far more than the 6 reports a minute one person is allowed; the limits read
// this when they are loaded, so it is set before any import runs
vi.hoisted(() => {
  process.env.RATE_LIMIT_FACTOR = '1000';
});

import { type BusinessDate, startOfBusinessDate } from '../../src/domain/dates';
import { newId } from '../../src/server/db/ids';
import {
  auditLog,
  guardianReports,
  nameAliases,
  products,
  reconciliationResults,
} from '../../src/server/db/schema';
import { ROUTES } from '../../src/server/http/registry';
import { APP_URL, call, configureApi, freshIp, makeUser, sessionCookie } from './api-helpers';
import { createBa, createOutlet, createRegion, rawSale, rawShift } from './fixtures';
import { openConnections } from './helpers';

const { appDb: db, appSql } = openConnections();
beforeAll(configureApi);

const at = (date: string, clock: string): Date => {
  const [h = 0, m = 0] = clock.split(':').map(Number);
  return new Date(startOfBusinessDate(date as BusinessDate).getTime() + (h * 60 + m) * 60_000);
};

/** The raw upload, as the browser sends it: file bytes as the body, the name in a header. */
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
const csvBytes = (text: string) => new TextEncoder().encode(text);

async function world() {
  const tag = `${[...Array(6)].map(() => 'abcdefghjkmnpqrstuvwxyz'[Math.floor(Math.random() * 23)]).join('')}`;
  const region = await createRegion(db);
  const alpha = await createOutlet(db, region.id, { name: `Guardian Alpha ${tag}` });
  const beta = await createOutlet(db, region.id, { name: `Guardian Beta ${tag}` });
  const [a, b] = [await createBa(db, region.id), await createBa(db, region.id)];
  const mk = async (name: string) => {
    const id = newId();
    await db
      .insert(products)
      .values({ id, range: 'GRD', name, guardianName: name, channel: 'RETAIL' });
    return id;
  };
  const serum = await mk(`${tag} serum 30ml`);
  const cream = await mk(`${tag} cream 50ml`);
  const lotion = await mk(`${tag} lotion 100ml`);
  const manager = await makeUser(db, { role: 'MANAGER' });
  const spv = await makeUser(db, { role: 'SPV' });

  const shiftA = await rawShift(db, { baId: a.id, outletId: alpha.id, date: '2027-05-04' });
  await rawSale(db, {
    shiftId: shiftA,
    baId: a.id,
    outletId: alpha.id,
    date: '2027-05-04',
    at: at('2027-05-04', '12:00'),
    items: [
      [serum, 6],
      [cream, 4],
    ],
  });
  await rawSale(db, {
    shiftId: shiftA,
    baId: a.id,
    outletId: alpha.id,
    date: '2027-05-04',
    at: at('2027-05-04', '13:00'),
    items: [
      [serum, 4],
      [lotion, 2],
    ],
  });
  await rawSale(db, {
    shiftId: shiftA,
    baId: a.id,
    outletId: alpha.id,
    date: '2027-05-04',
    at: at('2027-05-04', '14:00'),
    items: [[serum, 99]],
    voided: true,
  });
  const shiftB = await rawShift(db, { baId: b.id, outletId: beta.id, date: '2027-05-05' });
  await rawSale(db, {
    shiftId: shiftB,
    baId: b.id,
    outletId: beta.id,
    date: '2027-05-05',
    at: at('2027-05-05', '12:00'),
    items: [[serum, 3]],
  });
  // a sale in another month must not be claimed in May
  const shiftJune = await rawShift(db, { baId: b.id, outletId: beta.id, date: '2027-06-02' });
  await rawSale(db, {
    shiftId: shiftJune,
    baId: b.id,
    outletId: beta.id,
    date: '2027-06-02',
    at: at('2027-06-02', '12:00'),
    items: [[serum, 40]],
  });

  const report = [
    'Laporan Penjualan Uriage;;;',
    'Periode;Mei 2026;;',
    ';;;',
    'No;Nama Outlet;Nama Produk;Qty Terjual',
    `1;GDN ALPHA ${tag.toUpperCase()};URIAGE ${tag.toUpperCase()} SERUM 30 ML;6`,
    `2;GDN ALPHA ${tag.toUpperCase()};URIAGE ${tag.toUpperCase()} SERUM 30 ML;2`,
    `3;Alpha ${tag} Mall Lt 2;${tag} Creme 50ml;9`,
    `4;Beta ${tag};${tag} serum 30ml;5`,
    `5;Toko Tak Dikenal;${tag} serum 30ml;7`,
    `6;Beta ${tag};;3`,
  ].join('\n');
  return { tag, region, alpha, beta, a, b, serum, cream, lotion, manager, spv, report };
}
type W = Awaited<ReturnType<typeof world>>;

const mappingFor = { headerRow: 3, outlet: 1, product: 2, qty: 3, date: null };

describe('importing a Guardian report end to end', () => {
  it('upload, map, match names, reconcile: every number equals an independent calculation', async () => {
    const w = await world();
    const cookie = await sessionCookie(db, w.manager);

    // 1. upload: the columns are recognised by their headers
    const up = await upload(cookie, '2027-05', 'laporan-mei.csv', csvBytes(w.report));
    expect(up.status).toBe(201);
    expect(up.body.report).toMatchObject({
      month: '2027-05',
      status: 'UPLOADED',
      fileName: 'laporan-mei.csv',
    });
    expect(up.body.suggestion).toEqual(mappingFor);
    expect(up.body.suggestionComplete).toBe(true);
    expect(up.body.preview[3]).toEqual(['No', 'Nama Outlet', 'Nama Produk', 'Qty Terjual']);
    const id = up.body.report.id as string;

    // finalizing before the columns are mapped is refused
    expect(
      (await call('POST', '/guardian/reports/{id}/finalize', { cookie, params: { id } })).body.code,
    ).toBe('IMPORT_STATE');

    // 2. map: sure names are matched by themselves, doubtful ones come back with suggestions
    const mapped = await call('PUT', '/guardian/reports/{id}/mapping', {
      cookie,
      params: { id },
      body: { mapping: mappingFor, saveTemplateAs: `Format Guardian ${w.tag}` },
    });
    expect(mapped.status).toBe(200);
    const summary = mapped.body;
    expect(summary.report.status).toBe('MAPPED');
    expect(summary.rowCount).toBe(5);
    expect(summary.issueCount).toBe(1); // the row without a product name
    const outletByRaw = Object.fromEntries(summary.outlets.map((m: { raw: string }) => [m.raw, m]));
    const productByRaw = Object.fromEntries(
      summary.products.map((m: { raw: string }) => [m.raw, m]),
    );
    expect(outletByRaw[`GDN ALPHA ${w.tag.toUpperCase()}`]).toMatchObject({
      matched: true,
      targetId: w.alpha.id,
      rows: 2,
      qty: 8,
    });
    expect(outletByRaw[`Beta ${w.tag}`]).toMatchObject({ matched: true, targetId: w.beta.id });
    expect(outletByRaw[`Alpha ${w.tag} Mall Lt 2`]).toMatchObject({ matched: false });
    expect(outletByRaw[`Alpha ${w.tag} Mall Lt 2`].suggestions[0].id).toBe(w.alpha.id);
    expect(outletByRaw['Toko Tak Dikenal']).toMatchObject({ matched: false, suggestions: [] });
    expect(productByRaw[`URIAGE ${w.tag.toUpperCase()} SERUM 30 ML`]).toMatchObject({
      matched: true,
      targetId: w.serum,
    });
    expect(productByRaw[`${w.tag} Creme 50ml`]).toMatchObject({ matched: false });
    expect(productByRaw[`${w.tag} Creme 50ml`].suggestions[0].id).toBe(w.cream);
    expect(summary.unmatchedRows).toBe(2); // the Mall Lt 2 row (outlet and product) and the unknown shop

    // a saved template is offered next time
    const again = await call('GET', '/guardian/reports/{id}', { cookie, params: { id } });
    expect(
      again.body.templates.some((t: { name: string }) => t.name === `Format Guardian ${w.tag}`),
    ).toBe(true);

    // 3. confirm the doubtful ones, which are remembered as aliases
    await call('POST', '/guardian/reports/{id}/matches', {
      cookie,
      params: { id },
      body: { kind: 'OUTLET', raw: `Alpha ${w.tag} Mall Lt 2`, targetId: w.alpha.id },
    });
    const confirmed = await call('POST', '/guardian/reports/{id}/matches', {
      cookie,
      params: { id },
      body: { kind: 'PRODUCT', raw: `${w.tag} Creme 50ml`, targetId: w.cream },
    });
    expect(confirmed.body.unmatchedRows).toBe(1); // only the unknown shop is left
    expect(
      (await db.select().from(nameAliases).where(eq(nameAliases.productId, w.cream))).length,
    ).toBe(1);

    // 4. finalize
    const done = await call('POST', '/guardian/reports/{id}/finalize', { cookie, params: { id } });
    expect(done.status).toBe(200);
    expect(done.body.report.status).toBe('FINAL');
    expect(done.body.ignoredRows).toBe(1);

    const recon = await call('GET', '/guardian/reconciliation', {
      cookie,
      query: { month: '2027-05' },
    });
    expect(recon.body.status).toBe('FINAL');
    const row = (outletId: string, productId: string) =>
      recon.body.rows.find(
        (r: { outletId: string; productId: string }) =>
          r.outletId === outletId && r.productId === productId,
      );

    expect(row(w.alpha.id, w.serum)).toMatchObject({
      baId: w.a.id,
      claimed: 10,
      guardianQty: 8,
      verified: 8,
      diff: 2,
      status: 'MELEBIHI',
    });
    expect(row(w.alpha.id, w.cream)).toMatchObject({
      claimed: 4,
      guardianQty: 9,
      verified: 4,
      diff: 0,
      status: 'SESUAI',
    });
    expect(row(w.beta.id, w.serum)).toMatchObject({
      baId: w.b.id,
      claimed: 3,
      guardianQty: 5,
      verified: 3,
      status: 'SESUAI',
    });
    expect(row(w.alpha.id, w.lotion)).toMatchObject({
      claimed: 2,
      guardianQty: 0,
      verified: 0,
      diff: 2,
      status: 'TIDAK_ADA_DI_LAPORAN',
    });

    // claims are the same as a plain SQL sum of the non voided May sales
    const claims = await appSql`
      select s.outlet_id, i.product_id, s.ba_id, sum(i.qty)::int as n
      from sales s join sale_items i on i.sale_id = s.id
      where s.voided_at is null and s.business_date between '2027-05-01' and '2027-05-31'
        and s.outlet_id in (${w.alpha.id}, ${w.beta.id})
      group by 1, 2, 3`;
    expect(claims.length).toBe(4);
    for (const c of claims) {
      expect(row(c.outlet_id as string, c.product_id as string)?.claimed).toBe(c.n);
    }

    // verified share per DA and overall
    expect(recon.body.overall).toEqual({ claimed: 19, verified: 15, ratio: 15 / 19 });
    const perBa = Object.fromEntries(recon.body.perBa.map((p: { baId: string }) => [p.baId, p]));
    expect(perBa[w.a.id]).toMatchObject({ claimed: 16, verified: 12 });
    expect(perBa[w.b.id]).toMatchObject({ claimed: 3, verified: 3, ratio: 1 });

    // the stored results equal what the endpoint says
    const stored = await db
      .select()
      .from(reconciliationResults)
      .where(eq(reconciliationResults.reportId, id));
    expect(stored.reduce((sum, r) => sum + r.verified, 0)).toBe(15);
    expect(stored.every((r) => r.claimed === r.verified + r.diff)).toBe(true);

    // an SPV sees the same results; the month is final in the overview
    const spvView = await call('GET', '/guardian/reconciliation', {
      cookie: await sessionCookie(db, w.spv),
      query: { month: '2027-05' },
    });
    expect(spvView.body.overall).toEqual(recon.body.overall);
    const overview = await call('GET', '/analytics/overview', {
      cookie: await sessionCookie(db, w.spv),
      query: { from: '2027-05-01', to: '2027-05-31', regionId: w.region.id },
    });
    expect(overview.body.months).toEqual([{ month: '2027-05', status: 'FINAL' }]);
    const ratios = await call('GET', '/guardian/ratios', {
      cookie: await sessionCookie(db, w.spv),
    });
    expect(ratios.body.items.filter((r: { baId: string }) => r.baId === w.a.id)).toEqual([
      expect.objectContaining({ month: '2027-05', claimed: 16, verified: 12 }),
    ]);

    // the sheet is dropped after finalizing, and the whole import is audited
    const [report] = await db.select().from(guardianReports).where(eq(guardianReports.id, id));
    expect(report?.grid).toBeNull();
    const audit = (await db.select().from(auditLog).where(eq(auditLog.entityId, id))).map(
      (a) => a.action,
    );
    expect(audit).toEqual(
      expect.arrayContaining([
        'guardian.uploaded',
        'guardian.mapped',
        'guardian.match_confirmed',
        'guardian.finalized',
      ]),
    );
  });

  it('next month the confirmed names match by themselves, and a new final report replaces the old one', async () => {
    const w = await world();
    const cookie = await sessionCookie(db, w.manager);
    const first = await upload(cookie, '2027-05', 'mei.csv', csvBytes(w.report));
    const id = first.body.report.id as string;
    await call('PUT', '/guardian/reports/{id}/mapping', {
      cookie,
      params: { id },
      body: { mapping: mappingFor },
    });
    await call('POST', '/guardian/reports/{id}/matches', {
      cookie,
      params: { id },
      body: { kind: 'OUTLET', raw: `Alpha ${w.tag} Mall Lt 2`, targetId: w.alpha.id },
    });
    await call('POST', '/guardian/reports/{id}/matches', {
      cookie,
      params: { id },
      body: { kind: 'PRODUCT', raw: `${w.tag} Creme 50ml`, targetId: w.cream },
    });
    await call('POST', '/guardian/reports/{id}/finalize', { cookie, params: { id } });

    const june = await upload(cookie, '2027-06', 'juni.csv', csvBytes(w.report));
    const jid = june.body.report.id as string;
    const mapped = await call('PUT', '/guardian/reports/{id}/mapping', {
      cookie,
      params: { id: jid },
      body: { mapping: mappingFor },
    });
    expect(
      mapped.body.outlets.find((o: { raw: string }) => o.raw === `Alpha ${w.tag} Mall Lt 2`),
    ).toMatchObject({ matched: true, targetId: w.alpha.id });
    expect(
      mapped.body.products.find((p: { raw: string }) => p.raw === `${w.tag} Creme 50ml`),
    ).toMatchObject({ matched: true, targetId: w.cream });

    // a corrected re-import of May replaces the first
    const second = await upload(cookie, '2027-05', 'mei-baru.csv', csvBytes(w.report));
    const sid = second.body.report.id as string;
    await call('PUT', '/guardian/reports/{id}/mapping', {
      cookie,
      params: { id: sid },
      body: { mapping: mappingFor },
    });
    expect(
      (await call('POST', '/guardian/reports/{id}/finalize', { cookie, params: { id: sid } }))
        .status,
    ).toBe(200);
    const states = await db
      .select({ id: guardianReports.id, status: guardianReports.status })
      .from(guardianReports)
      .where(and(eq(guardianReports.month, '2027-05')));
    expect(states.find((s) => s.id === id)?.status).toBe('REPLACED');
    expect(states.find((s) => s.id === sid)?.status).toBe('FINAL');
    const reports = await call('GET', '/guardian/reports', {
      cookie: await sessionCookie(db, w.spv),
    });
    expect(reports.body.items.length).toBeGreaterThanOrEqual(3);
  });

  it('leaving a name unmatched removes the alias again', async () => {
    const w = await world();
    const cookie = await sessionCookie(db, w.manager);
    const up = await upload(cookie, '2027-05', 'mei.csv', csvBytes(w.report));
    const id = up.body.report.id as string;
    await call('PUT', '/guardian/reports/{id}/mapping', {
      cookie,
      params: { id },
      body: { mapping: mappingFor },
    });
    const raw = `Alpha ${w.tag} Mall Lt 2`;
    await call('POST', '/guardian/reports/{id}/matches', {
      cookie,
      params: { id },
      body: { kind: 'OUTLET', raw, targetId: w.alpha.id },
    });
    expect(
      (await db.select().from(nameAliases).where(eq(nameAliases.outletId, w.alpha.id))).length,
    ).toBe(1);
    const undone = await call('POST', '/guardian/reports/{id}/matches', {
      cookie,
      params: { id },
      body: { kind: 'OUTLET', raw, targetId: null },
    });
    expect(undone.body.outlets.find((o: { raw: string }) => o.raw === raw)).toMatchObject({
      matched: false,
    });
    expect(
      (await db.select().from(nameAliases).where(eq(nameAliases.outletId, w.alpha.id))).length,
    ).toBe(0);
  });

  it('reads an Excel file the same way, with numbers and dates in cells', async () => {
    const w = await world();
    const cookie = await sessionCookie(db, w.manager);
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet('Penjualan');
    sheet.addRow(['Laporan Guardian']);
    sheet.addRow(['No', 'Outlet', 'Produk', 'Qty', 'Tanggal']);
    sheet.addRow([
      1,
      `Guardian Alpha ${w.tag}`,
      `${w.tag} serum 30ml`,
      8,
      new Date(Date.UTC(2027, 4, 4)),
    ]);
    sheet.addRow([
      2,
      `Guardian Beta ${w.tag}`,
      `${w.tag} serum 30ml`,
      { formula: 'A3+4', result: 5 },
      new Date(Date.UTC(2027, 4, 5)),
    ]);
    sheet.addRow([
      3,
      `Guardian Beta ${w.tag}`,
      `${w.tag} serum 30ml`,
      100,
      new Date(Date.UTC(2027, 5, 5)),
    ]); // June: outside May
    const bytes = new Uint8Array(await book.xlsx.writeBuffer());
    const up = await upload(cookie, '2027-05', 'laporan.xlsx', bytes);
    expect(up.status).toBe(201);
    expect(up.body.suggestion).toEqual({ headerRow: 1, outlet: 1, product: 2, qty: 3, date: 4 });
    expect(up.body.preview[2]).toEqual([
      '1',
      `Guardian Alpha ${w.tag}`,
      `${w.tag} serum 30ml`,
      '8',
      '2027-05-04',
    ]);
    const id = up.body.report.id as string;
    const mapped = await call('PUT', '/guardian/reports/{id}/mapping', {
      cookie,
      params: { id },
      body: { mapping: up.body.suggestion },
    });
    expect(mapped.body.rowCount).toBe(2);
    // a row of another month is left out and counted, not reported as a problem
    expect(mapped.body.issues).toEqual([]);
    expect(mapped.body.setAside).toMatchObject({ outsideMonthRows: 1 });
    expect(mapped.body.unmatchedRows).toBe(0);
    const done = await call('POST', '/guardian/reports/{id}/finalize', { cookie, params: { id } });
    expect(done.status).toBe(200);
    const recon = await call('GET', '/guardian/reconciliation', {
      cookie,
      query: { month: '2027-05' },
    });
    const alphaSerum = recon.body.rows.find(
      (r: { outletId: string; productId: string }) =>
        r.outletId === w.alpha.id && r.productId === w.serum,
    );
    expect(alphaSerum).toMatchObject({ claimed: 10, guardianQty: 8, status: 'MELEBIHI' });
  });
});

describe('what the import refuses', () => {
  it('files of the wrong kind, too big, or unreadable', async () => {
    const w = await world();
    const cookie = await sessionCookie(db, w.manager);
    expect((await upload(cookie, '2027-05', 'laporan.doc', csvBytes('a,b'))).body.code).toBe(
      'FILE_TYPE_UNSUPPORTED',
    );
    expect((await upload(cookie, '2027-05', 'laporan.pdf', csvBytes('%PDF'))).status).toBe(415);
    const fake = await upload(
      cookie,
      '2027-05',
      'laporan.xlsx',
      csvBytes('this is not a zip file'),
    );
    expect([fake.status, fake.body.code]).toEqual([415, 'FILE_TYPE_UNSUPPORTED']);
    const broken = await upload(
      cookie,
      '2027-05',
      'laporan.xlsx',
      new Uint8Array([0x50, 0x4b, 1, 2, 3, 4]),
    );
    expect([broken.status, broken.body.code]).toEqual([422, 'FILE_UNREADABLE']);
    const empty = await upload(cookie, '2027-05', 'laporan.csv', new Uint8Array());
    expect(empty.status).toBe(422);
    const big = await upload(cookie, '2027-05', 'besar.csv', new Uint8Array(5_000_001));
    expect([big.status, big.body.code, big.body.details.maxMb]).toEqual([413, 'FILE_TOO_LARGE', 5]);
    const binary = await upload(cookie, '2027-05', 'biner.csv', new Uint8Array([1, 0, 2, 0, 3]));
    expect(binary.status).toBe(415);
    expect((await upload(cookie, '2026-13', 'laporan.csv', csvBytes('a,b'))).status).toBe(400);
  });

  it('an incomplete or repeated column choice, and steps out of order', async () => {
    const w = await world();
    const cookie = await sessionCookie(db, w.manager);
    const up = await upload(cookie, '2027-05', 'mei.csv', csvBytes(w.report));
    const id = up.body.report.id as string;
    const put = (mapping: object) =>
      call('PUT', '/guardian/reports/{id}/mapping', { cookie, params: { id }, body: { mapping } });
    expect((await put({ ...mappingFor, qty: -1 })).body.code).toBe('VALIDATION_FAILED');
    expect((await put({ ...mappingFor, qty: 1 })).body.code).toBe('VALIDATION_FAILED');
    // a mapping that points at columns with no numbers finds no rows
    expect((await put({ headerRow: 3, outlet: 0, product: 1, qty: 2, date: null })).status).toBe(
      422,
    );
    // confirming before mapping is not possible
    const early = await call('POST', '/guardian/reports/{id}/matches', {
      cookie,
      params: { id },
      body: { kind: 'OUTLET', raw: 'x', targetId: w.alpha.id },
    });
    expect(early.body.code).toBe('IMPORT_STATE');
    expect(
      (await call('GET', '/guardian/reports/{id}', { cookie, params: { id: crypto.randomUUID() } }))
        .status,
    ).toBe(404);
  });

  it('a month without a final report is provisional, never an error', async () => {
    const w = await world();
    const view = await call('GET', '/guardian/reconciliation', {
      cookie: await sessionCookie(db, w.spv),
      query: { month: '2031-01' },
    });
    expect(view.body).toEqual({
      month: '2031-01',
      status: 'SEMENTARA',
      report: null,
      rows: [],
      perBa: [],
      overall: { claimed: 0, verified: 0, ratio: null },
    });
  });
});

void ({} as W);
