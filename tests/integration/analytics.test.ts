import { eq } from 'drizzle-orm';
import ExcelJS from 'exceljs';
import { beforeAll, describe, expect, it } from 'vitest';
import { type BusinessDate, startOfBusinessDate } from '../../src/domain/dates';
import { auditLog } from '../../src/server/db/schema';
import {
  live,
  monthlyAverage,
  overview,
  rankBas,
  rankOutlets,
  rankProducts,
  rankRegions,
  trend,
} from '../../src/server/services/analytics';
import { call, configureApi, makeUser, sessionCookie } from './api-helpers';
import {
  createBa,
  createOutlet,
  createProducts,
  createRegion,
  rawSale,
  rawShift,
} from './fixtures';
import { openConnections } from './helpers';

const { appDb: db, appSql } = openConnections();
beforeAll(configureApi);

const at = (date: string, clock: string): Date => {
  const [h = 0, m = 0] = clock.split(':').map(Number);
  return new Date(startOfBusinessDate(date as BusinessDate).getTime() + (h * 60 + m) * 60_000);
};

async function seed() {
  const region = await createRegion(db);
  const other = await createRegion(db);
  const o1 = await createOutlet(db, region.id);
  const o2 = await createOutlet(db, region.id);
  const o3 = await createOutlet(db, other.id);
  const [a, b, c] = [
    await createBa(db, region.id),
    await createBa(db, region.id),
    await createBa(db, other.id),
  ];
  const [p1, p2, p3] = (await createProducts(db, 3)) as [string, string, string];

  const day = async (
    ba: { id: string },
    outletId: string,
    date: string,
    sales: Array<Array<[string, number]>>,
    voidIndex = -1,
  ) => {
    const shiftId = await rawShift(db, { baId: ba.id, outletId, date });
    for (const [i, items] of sales.entries()) {
      await rawSale(db, {
        shiftId,
        baId: ba.id,
        outletId,
        date,
        at: at(date, `1${i}:00`),
        items,
        voided: i === voidIndex,
      });
    }
  };
  await day(a, o1.id, '2026-02-03', [
    [
      [p1, 5],
      [p2, 3],
    ],
    [[p1, 1]],
  ]);
  await day(a, o1.id, '2026-02-04', [[[p1, 2]]]);
  await day(a, o1.id, '2026-03-10', [[[p3, 4]]]);
  await day(b, o2.id, '2026-02-03', [[[p2, 7]]]);
  await day(
    b,
    o2.id,
    '2026-03-10',
    [
      [
        [p1, 2],
        [p2, 2],
      ],
      [[p3, 50]],
    ],
    1,
  ); // the second sale is voided
  await day(b, o2.id, '2026-03-11', [[[p1, 9]]]);
  await day(c, o3.id, '2026-03-10', [[[p1, 100]]]); // another region
  return { region, other, o1, o2, o3, a, b, c, p1, p2, p3 };
}
type Seed = Awaited<ReturnType<typeof seed>>;

const range = (s: Seed, from: string, to: string, extra: Record<string, string> = {}) => ({
  from,
  to,
  regionId: s.region.id,
  ...extra,
});

/** Independent SQL for the totals of a region and a date range. */
async function sqlTotals(regionId: string, from: string, to: string) {
  const [sold] = await appSql`
    select coalesce(sum(i.qty), 0)::int as units, count(distinct s.id)::int as tx
    from sales s join outlets o on o.id = s.outlet_id left join sale_items i on i.sale_id = s.id
    where o.region_id = ${regionId} and s.voided_at is null and s.business_date between ${from} and ${to}`;
  const [days] = await appSql`
    select count(*)::int as days, count(distinct h.ba_id)::int as bas
    from shifts h join outlets o on o.id = h.outlet_id
    where o.region_id = ${regionId} and h.business_date between ${from} and ${to}`;
  return {
    units: sold?.units as number,
    tx: sold?.tx as number,
    days: days?.days as number,
    bas: days?.bas as number,
  };
}

describe('analytics match independent SQL', () => {
  it('overview: totals, per transaction and per active day, and the period before', async () => {
    const s = await seed();
    const result = await overview(db, range(s, '2026-03-01', '2026-03-31'));
    const march = await sqlTotals(s.region.id, '2026-03-01', '2026-03-31');
    expect([result.units, result.transactions, result.activeDays, result.activeBas]).toEqual([
      march.units,
      march.tx,
      march.days,
      march.bas,
    ]);
    expect([result.units, result.transactions, result.activeDays, result.activeBas]).toEqual([
      4 + 4 + 9,
      3,
      3,
      2,
    ]);
    expect(result.unitsPerTransaction).toBeCloseTo(17 / 3);
    expect(result.unitsPerActiveDay).toBeCloseTo(17 / 3);

    // the 31 days before 1 March are 29 January to 28 February
    const before = await sqlTotals(s.region.id, '2026-01-29', '2026-02-28');
    expect(result.previous).toEqual({
      units: before.units,
      transactions: before.tx,
      activeDays: before.days,
    });
    expect(result.previous.units).toBe(5 + 3 + 1 + 2 + 7);
  });

  it('marks months final only after a reconciled Guardian report', async () => {
    const s = await seed();
    const feb = await overview(db, range(s, '2026-02-01', '2026-03-31'));
    expect(feb.months).toEqual([
      { month: '2026-02', status: 'SEMENTARA' },
      { month: '2026-03', status: 'SEMENTARA' },
    ]);
  });

  it('DA ranking by units, with active days and units per day', async () => {
    const s = await seed();
    const rows = await rankBas(db, range(s, '2026-02-01', '2026-03-31'));
    expect(rows.map((r) => r.baId)).toEqual([s.b.id, s.a.id]);
    const [first, second] = rows;
    // a: 5+3+1+2+4 = 15 units in 3 days, b: 7+2+2+9 = 20 units in 3 days
    expect(first).toMatchObject({ baId: s.b.id, units: 20, activeDays: 3, transactions: 3 });
    expect(second).toMatchObject({ baId: s.a.id, units: 15, activeDays: 3, transactions: 4 });
    expect(first?.unitsPerActiveDay).toBeCloseTo(20 / 3);
    expect(first?.regionName).toBeTruthy();
    for (const row of rows) {
      const [check] =
        await appSql`select coalesce(sum(i.qty),0)::int as n from sales s join sale_items i on i.sale_id=s.id where s.ba_id=${row.baId} and s.voided_at is null and s.business_date between '2026-02-01' and '2026-03-31'`;
      expect(row.units).toBe(check?.n);
    }
  });

  it('outlet and region ranking (the region ranking ignores the region filter itself)', async () => {
    const s = await seed();
    const outlets = await rankOutlets(db, range(s, '2026-02-01', '2026-03-31'));
    expect(outlets.map((o) => [o.outletId, o.units, o.activeDays])).toEqual([
      [s.o2.id, 20, 3],
      [s.o1.id, 15, 3],
    ]);
    const regions = await rankRegions(db, { from: '2026-03-01', to: '2026-03-31' });
    const mine = regions.find((r) => r.regionId === s.region.id);
    const theirs = regions.find((r) => r.regionId === s.other.id);
    expect(mine).toMatchObject({ units: 17, activeBas: 2 });
    expect(theirs).toMatchObject({ units: 100, activeBas: 1 });
    expect(regions.findIndex((r) => r.regionId === s.other.id)).toBeLessThan(
      regions.findIndex((r) => r.regionId === s.region.id),
    );
  });

  it('best selling products overall and for one outlet, limited to the top N', async () => {
    const s = await seed();
    const all = await rankProducts(db, { ...range(s, '2026-02-01', '2026-03-31'), limit: 10 });
    expect(all.map((r) => [r.productId, r.units])).toEqual([
      [s.p1, 5 + 1 + 2 + 2 + 9],
      [s.p2, 3 + 7 + 2],
      [s.p3, 4],
    ]);
    const top1 = await rankProducts(db, { ...range(s, '2026-02-01', '2026-03-31'), limit: 1 });
    expect(top1).toHaveLength(1);
    const forOutlet = await rankProducts(db, {
      from: '2026-02-01',
      to: '2026-03-31',
      limit: 10,
      forOutletId: s.o1.id,
    });
    expect(forOutlet.map((r) => [r.productId, r.units])).toEqual([
      [s.p1, 8],
      [s.p3, 4],
      [s.p2, 3],
    ]);
    const nothing = await rankProducts(db, { ...range(s, '2030-01-01', '2030-01-31'), limit: 10 });
    expect(nothing).toEqual([]);
  });

  it('filters combine: region, outlet and DA', async () => {
    const s = await seed();
    const onlyA = await overview(db, range(s, '2026-02-01', '2026-03-31', { baId: s.a.id }));
    expect(onlyA.units).toBe(15);
    const wrongPair = await overview(
      db,
      range(s, '2026-02-01', '2026-03-31', { baId: s.a.id, outletId: s.o2.id }),
    );
    expect([wrongPair.units, wrongPair.activeDays]).toEqual([0, 0]);
    const foreign = await overview(db, {
      from: '2026-02-01',
      to: '2026-03-31',
      regionId: s.other.id,
    });
    expect(foreign.units).toBe(100);
  });

  it('units per active work day for each month', async () => {
    const s = await seed();
    const months = await monthlyAverage(db, range(s, '2026-01-01', '2026-03-31'));
    expect(months).toEqual(
      [
        { month: '2026-01', units: 0, activeDays: 0, unitsPerActiveDay: 0 },
        { month: '2026-02', units: 18 + 0 + 0, activeDays: 3, unitsPerActiveDay: 6 },
        { month: '2026-03', units: 17, activeDays: 3, unitsPerActiveDay: 17 / 3 },
      ].map((m) => (m.month === '2026-02' ? { ...m, units: 5 + 3 + 1 + 2 + 7 } : m)),
    );
  });

  it('a trend by day, week and month adds up to the total and fills the gaps', async () => {
    const s = await seed();
    const q = range(s, '2026-02-01', '2026-03-31');
    const total = (await overview(db, q)).units;
    for (const grain of ['day', 'week', 'month'] as const) {
      const points = await trend(db, { ...q, grain });
      expect(
        points.reduce((sum, p) => sum + p.units, 0),
        grain,
      ).toBe(total);
    }
    const daily = await trend(db, { ...q, grain: 'day' });
    expect(daily).toHaveLength(28 + 31);
    expect(daily.find((p) => p.bucket === '2026-02-03')).toMatchObject({
      units: 16,
      transactions: 3,
    });
    expect(daily.find((p) => p.bucket === '2026-02-05')).toMatchObject({
      units: 0,
      transactions: 0,
    });
    const weekly = await trend(db, { ...q, grain: 'week' });
    expect(weekly[0]?.bucket).toBe('2026-01-26'); // weeks start on Monday
    expect(weekly.every((p) => new Date(`${p.bucket}T00:00:00Z`).getUTCDay() === 1)).toBe(true);
    expect(weekly.find((p) => p.bucket === '2026-02-02')?.units).toBe(16 + 2); // 3 and 4 February
    const monthly = await trend(db, { ...q, grain: 'month' });
    expect(monthly.map((p) => [p.bucket, p.units])).toEqual([
      ['2026-02-01', 18],
      ['2026-03-01', 17],
    ]);
  });

  it('live: who opened today, the totals and the latest sales', async () => {
    const s = await seed();
    const now = at('2026-03-10', '20:00');
    const result = await live(db, now);
    expect(result.businessDate).toBe('2026-03-10');
    const mine = result.shifts.filter((x) => [s.a.id, s.b.id].includes(x.baId));
    expect(mine.map((x) => [x.baId, x.units, x.transactions, x.status]).sort()).toEqual(
      [
        [s.a.id, 4, 1, 'CLOSED'],
        [s.b.id, 4, 1, 'CLOSED'],
      ].sort(),
    );
    expect(result.totalUnits).toBeGreaterThanOrEqual(108);
    expect(result.recent.length).toBeGreaterThan(0);
    expect(result.recent.every((r) => r.summary.length > 0)).toBe(true);
    // a voided sale never shows in the feed
    expect(result.recent.some((r) => r.summary.includes('50x'))).toBe(false);
  });
});

describe('the endpoints', () => {
  it('reject an upside down or huge range, and bad dates', async () => {
    const manager = await makeUser(db, { role: 'MANAGER' });
    const cookie = await sessionCookie(db, manager);
    const bad = async (query: Record<string, string>) =>
      (await call('GET', '/analytics/overview', { cookie, query })).status;
    expect(await bad({ from: '2026-03-31', to: '2026-03-01' })).toBe(400);
    expect(await bad({ from: '2020-01-01', to: '2026-03-01' })).toBe(400);
    expect(await bad({ from: 'kemarin', to: '2026-03-01' })).toBe(400);
    expect(await bad({ from: '2026-02-31', to: '2026-03-01' })).toBe(400);
    expect(await bad({ from: '2026-03-01' })).toBe(400);
    expect(await bad({ from: '2026-03-01', to: '2026-03-31' })).toBe(200);
  });

  it('an SPV can read every dashboard endpoint', async () => {
    const spv = await makeUser(db, { role: 'SPV' });
    const cookie = await sessionCookie(db, spv);
    const q = { from: '2026-03-01', to: '2026-03-31' };
    for (const path of [
      '/analytics/overview',
      '/analytics/ba-ranking',
      '/analytics/outlet-ranking',
      '/analytics/region-ranking',
      '/analytics/product-ranking',
      '/analytics/monthly-average',
      '/analytics/trend',
    ]) {
      expect((await call('GET', path, { cookie, query: q })).status, path).toBe(200);
    }
    expect((await call('GET', '/analytics/live', { cookie })).status).toBe(200);
  });
});

describe('exports', () => {
  it('a CSV ranking opens in Excel: BOM, quoted text, one row per DA', async () => {
    const s = await seed();
    const manager = await makeUser(db, { role: 'MANAGER' });
    const cookie = await sessionCookie(db, manager);
    const response = await call('GET', '/exports/{kind}', {
      cookie,
      params: { kind: 'ranking-ba' },
      query: { ...range(s, '2026-02-01', '2026-03-31'), format: 'csv' },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/csv');
    expect(response.headers.get('content-disposition')).toContain(
      'ranking-ba_2026-02-01_2026-03-31.csv',
    );
    // reading a response as text drops the BOM; toCsv itself is checked in the unit tests
    const lines = (response.body as string).trim().split('\r\n');
    expect(lines[0]).toBe(
      'Peringkat,DA,Wilayah,Unit terjual,Transaksi,Hari aktif,Unit per hari aktif',
    );
    expect(lines).toHaveLength(3);
    expect(lines[1]?.split(',')[3]).toBe('20');
  });

  it('an Excel file has a header row, the right rows, and the export is audited', async () => {
    const s = await seed();
    const spv = await makeUser(db, { role: 'SPV' });
    const cookie = await sessionCookie(db, spv);
    const res = await (async () => {
      const { handler } = (await import('../../src/server/http/registry')).ROUTES.find(
        (r) => r.spec.method === 'GET' && r.spec.path === '/exports/{kind}',
      ) as never as { handler: (r: Request, c: unknown) => Promise<Response> };
      const url = `http://app.test/api/v1/exports/log-penjualan?${new URLSearchParams({ ...range(s, '2026-02-01', '2026-03-31'), format: 'xlsx' })}`;
      return handler(new Request(url, { headers: { cookie, 'x-forwarded-for': '10.9.9.9' } }), {
        params: Promise.resolve({ kind: 'log-penjualan' }),
      });
    })();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('spreadsheetml');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(await res.arrayBuffer()) as never);
    const sheet = workbook.worksheets[0] as ExcelJS.Worksheet;
    expect((sheet.getRow(1).values as string[]).slice(1)).toEqual([
      'Tanggal',
      'Waktu',
      'DA',
      'Outlet',
      'Produk',
      'Qty',
      'Status',
      'Alasan batal',
      // the metadata of every sale (D103); an SPV gets no customer columns
      'Diambil (jam perangkat, WIB)',
      'Dicatat oleh',
    ]);
    // one row per item, voided ones included and marked
    const rows = sheet.rowCount - 1;
    const [expected] =
      await appSql`select count(*)::int as n from sale_items i join sales s on s.id = i.sale_id join outlets o on o.id = s.outlet_id where o.region_id = ${s.region.id} and s.business_date between '2026-02-01' and '2026-03-31'`;
    expect(rows).toBe(expected?.n);
    const statuses = new Set<string>();
    sheet.eachRow((row, n) => n > 1 && statuses.add(String(row.getCell(7).value)));
    expect(statuses).toEqual(new Set(['Aktif', 'Dibatalkan']));

    const audit = await db.select().from(auditLog).where(eq(auditLog.actorUserId, spv.id));
    expect(audit.some((a) => a.action === 'export.downloaded')).toBe(true);
  });

  it('a DA is refused and an unknown export does not exist', async () => {
    const region = await createRegion(db);
    const ba = await createBa(db, region.id);
    const q = { from: '2026-03-01', to: '2026-03-31', format: 'csv' };
    expect(
      (
        await call('GET', '/exports/{kind}', {
          cookie: await sessionCookie(db, ba),
          params: { kind: 'ranking-ba' },
          query: q,
        })
      ).status,
    ).toBe(403);
    const manager = await makeUser(db, { role: 'MANAGER' });
    expect(
      (
        await call('GET', '/exports/{kind}', {
          cookie: await sessionCookie(db, manager),
          params: { kind: 'rahasia' },
          query: q,
        })
      ).status,
    ).toBe(404);
  });
});
