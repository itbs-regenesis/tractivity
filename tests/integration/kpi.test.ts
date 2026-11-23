import { and, eq, isNull, sql } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type BusinessDate, startOfBusinessDate } from '../../src/domain/dates';
import { AppError } from '../../src/domain/errors';
import {
  auditLog,
  nonWorkingDays,
  products,
  saleItems,
  sales,
  shifts,
} from '../../src/server/db/schema';
import {
  attainmentFor,
  createKpi,
  createTargets,
  deactivateKpi,
  deactivateTarget,
  getKpi,
  kpiHistory,
  listKpis,
  markNonWorking,
  patchKpi,
  patchTarget,
  performanceFor,
  unmarkNonWorking,
} from '../../src/server/services/kpi';
import { createSale } from '../../src/server/services/sales';
import { updateSettings } from '../../src/server/services/settings';
import { openShift } from '../../src/server/services/shifts';
import { call, configureApi, makeUser, sessionCookie } from './api-helpers';
import {
  activeProductIds,
  actorOf,
  allCounts,
  context,
  createBa,
  createOutlet,
  createProducts,
  createRegion,
  rawSale,
  rawShift,
} from './fixtures';
import { openConnections } from './helpers';

const { appDb: db, appSql, migratorSql } = openConnections();
beforeAll(configureApi);
// KPIs are global, so every test starts from none. Only the schema owner may delete them.
beforeEach(async () => {
  await migratorSql`delete from targets`;
  await migratorSql`delete from kpi_definitions`;
});

const at = (date: string, clock: string): Date => {
  const [h = 0, m = 0, s = 0] = clock.split(':').map(Number);
  return new Date(
    startOfBusinessDate(date as BusinessDate).getTime() + ((h * 60 + m) * 60 + s) * 1000,
  );
};
const code = async (run: () => Promise<unknown>): Promise<string> => {
  try {
    await run();
  } catch (error) {
    if (error instanceof AppError) return error.code;
    throw error;
  }
  return 'OK';
};

async function world() {
  const region = await createRegion(db);
  const o1 = await createOutlet(db, region.id);
  const o2 = await createOutlet(db, region.id);
  const [a, b, c] = [
    await createBa(db, region.id),
    await createBa(db, region.id),
    await createBa(db, region.id),
  ];
  const manager = await makeUser(db, { role: 'MANAGER' });
  const [p1, p2, p3] = await createProducts(
    db,
    3,
    `RNG${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
  );
  const range = (
    await db
      .select({ range: products.range })
      .from(products)
      .where(eq(products.id, p1 as string))
  )[0]?.range as string;
  return {
    region,
    o1,
    o2,
    a,
    b,
    c,
    manager,
    p1: p1 as string,
    p2: p2 as string,
    p3: p3 as string,
    range,
    ctx: context(manager.id),
  };
}
type World = Awaited<ReturnType<typeof world>>;

/** Work days with sales laid straight into the tables, so dates can be anything. */
async function sell(
  _w: World,
  ba: { id: string },
  outletId: string,
  date: string,
  sales_: Array<Array<[string, number]>>,
  opts: { time?: string; voidFirst?: boolean } = {},
) {
  const shiftId = await rawShift(db, { baId: ba.id, outletId, date });
  let n = 0;
  for (const items of sales_) {
    await rawSale(db, {
      shiftId,
      baId: ba.id,
      outletId,
      date,
      at: at(date, opts.time ?? '12:00'),
      items,
      ...(opts.voidFirst && n === 0 && { voided: true }),
    });
    n++;
  }
  return shiftId;
}

/** The independent check: units sold by one DA in a date range, straight from SQL. */
async function sqlUnits(
  baId: string,
  from: string,
  to: string,
  by: { productId?: string; range?: string } = {},
) {
  const rows = await appSql`
    select coalesce(sum(i.qty), 0)::int as n
    from sales s join sale_items i on i.sale_id = s.id join products p on p.id = i.product_id
    where s.ba_id = ${baId} and s.voided_at is null and s.business_date between ${from} and ${to}
      and (${by.productId ?? null}::uuid is null or p.id = ${by.productId ?? null}::uuid)
      and (${by.range ?? null}::text is null or p.range = ${by.range ?? null}::text)`;
  return rows[0]?.n as number;
}
async function sqlTransactions(baId: string, from: string, to: string) {
  const rows =
    await appSql`select count(*)::int as n from sales where ba_id = ${baId} and voided_at is null and business_date between ${from} and ${to}`;
  return rows[0]?.n as number;
}
async function sqlDays(baId: string, from: string, to: string) {
  const rows =
    await appSql`select count(*)::int as n from shifts where ba_id = ${baId} and business_date between ${from} and ${to}`;
  return rows[0]?.n as number;
}

const NOW = at('2026-05-20', '12:00');

describe('attainment matches an independent SQL check on seeded data', () => {
  it('every metric, for a month in progress', async () => {
    const w = await world();
    await sell(w, w.a, w.o1.id, '2026-05-04', [
      [
        [w.p1, 3],
        [w.p2, 2],
      ],
      [[w.p1, 1]],
    ]);
    await sell(w, w.a, w.o1.id, '2026-05-05', [[[w.p3, 4]]], { voidFirst: true }); // a voided sale: not counted
    await sell(w, w.a, w.o2.id, '2026-05-12', [
      [[w.p2, 6]],
      [
        [w.p3, 1],
        [w.p1, 2],
      ],
      [[w.p1, 1]],
    ]);
    await sell(w, w.a, w.o1.id, '2026-04-30', [[[w.p1, 50]]]); // last month: not counted
    await sell(w, w.b, w.o1.id, '2026-05-06', [[[w.p1, 70]]]); // another DA: not counted

    const metrics = [
      ['unit_terjual', {}],
      ['unit_terjual_per_sku', { productId: w.p1 }],
      ['unit_terjual_per_sku', { productRange: w.range }],
      ['jumlah_transaksi', {}],
      ['unit_per_transaksi', {}],
      ['hari_aktif', {}],
    ] as const;
    const kpis = [];
    for (const [i, [metric, filter]] of metrics.entries()) {
      const kpi = await createKpi(
        db,
        w.ctx,
        { name: `KPI ${i}`, metric, period: 'MONTHLY', ...filter, validFrom: '2026-01-01' },
        NOW,
      );
      await createTargets(
        db,
        w.ctx,
        {
          seriesId: kpi.seriesId,
          scope: 'BA',
          baIds: [w.a.id],
          outletIds: [],
          value: 10,
          weight: 1,
          capPct: 100,
          proportional: false,
        },
        NOW,
      );
      kpis.push(kpi);
    }

    const perf = await performanceFor(db, w.a.id, NOW);
    const byName = Object.fromEntries(perf.monthly.items.map((it) => [it.kpiName, it]));

    const from = '2026-05-01';
    const to = '2026-05-31';
    const units = await sqlUnits(w.a.id, from, to);
    const tx = await sqlTransactions(w.a.id, from, to);
    expect(byName['KPI 0']?.actual).toBe(units);
    expect(byName['KPI 0']?.actual).toBe(3 + 2 + 1 + 6 + 1 + 2 + 1);
    expect(byName['KPI 1']?.actual).toBe(await sqlUnits(w.a.id, from, to, { productId: w.p1 }));
    expect(byName['KPI 2']?.actual).toBe(await sqlUnits(w.a.id, from, to, { range: w.range }));
    expect(byName['KPI 3']?.actual).toBe(tx);
    expect(byName['KPI 4']?.actual).toBeCloseTo(units / tx, 10);
    expect(byName['KPI 5']?.actual).toBe(await sqlDays(w.a.id, from, to));
    expect(byName['KPI 5']?.actual).toBe(3);

    // attainment and colour follow from those numbers
    expect(byName['KPI 0']?.pct).toBeCloseTo((units / 10) * 100, 6);
    expect(byName['KPI 0']?.status).toBe('green');
    expect(byName['KPI 5']?.status).toBe('red'); // 3 of 10 days
    // weekly and daily groups have nothing, because no such KPIs exist
    expect(perf.daily.items).toEqual([]);
    expect(perf.weekly.items).toEqual([]);
  });

  it('daily and weekly windows, and the combined score of two KPIs', async () => {
    const w = await world();
    await sell(w, w.a, w.o1.id, '2026-05-18', [[[w.p1, 5]]]); // Monday of the week
    await sell(w, w.a, w.o1.id, '2026-05-20', [[[w.p1, 3]], [[w.p2, 2]]]); // today (Wednesday)
    await sell(w, w.a, w.o1.id, '2026-05-17', [[[w.p1, 9]]]); // the Sunday before
    const day = await createKpi(
      db,
      w.ctx,
      { name: 'Harian', metric: 'unit_terjual', period: 'DAILY', validFrom: '2026-01-01' },
      NOW,
    );
    const week = await createKpi(
      db,
      w.ctx,
      { name: 'Mingguan', metric: 'jumlah_transaksi', period: 'WEEKLY', validFrom: '2026-01-01' },
      NOW,
    );
    await createTargets(
      db,
      w.ctx,
      {
        seriesId: day.seriesId,
        scope: 'ALL',
        baIds: [],
        outletIds: [],
        value: 10,
        weight: 1,
        capPct: 100,
        proportional: false,
      },
      NOW,
    );
    await createTargets(
      db,
      w.ctx,
      {
        seriesId: week.seriesId,
        scope: 'ALL',
        baIds: [],
        outletIds: [],
        value: 4,
        weight: 3,
        capPct: 100,
        proportional: false,
      },
      NOW,
    );

    const perf = await performanceFor(db, w.a.id, NOW);
    expect(perf.daily.items[0]?.actual).toBe(5);
    expect(perf.daily.score).toBeCloseTo(50);
    expect(perf.weekly.items[0]?.actual).toBe(
      await sqlTransactions(w.a.id, '2026-05-18', '2026-05-24'),
    );
    expect(perf.weekly.items[0]?.actual).toBe(3);
    expect(perf.weekly.score).toBeCloseTo(75);
    expect(perf.weekly.scoreStatus).toBe('yellow');
    expect(perf.daily.scoreStatus).toBe('red');
  });

  it('a sale at 23:59:59 and one at 00:00:01 Jakarta land in different months, across the UTC date line', async () => {
    const w = await world();
    const day1 = '2026-05-31';
    const day2 = '2026-06-01';
    const counts = await allCounts(db, 6);
    const m = actorOf(w.a);
    await openShift(
      db,
      context(w.a.id),
      m,
      { clientUuid: crypto.randomUUID(), outletId: w.o1.id, counts },
      at(day1, '09:00'),
    );
    const lastSecond = at(day1, '23:59:59'); // 16:59:59Z, still the 31st in UTC too
    const firstSecond = at(day2, '00:00:01'); // 17:00:01Z on the 31st in UTC, already June in Jakarta
    expect(firstSecond.toISOString().slice(0, 10)).toBe('2026-05-31');
    const [p1] = await activeProductIds(db);
    const one = await createSale(
      db,
      context(w.a.id),
      m,
      { clientUuid: crypto.randomUUID(), items: [{ productId: p1 as string, qty: 2 }] },
      lastSecond,
    );
    await openShift(
      db,
      context(w.a.id),
      m,
      { clientUuid: crypto.randomUUID(), outletId: w.o1.id, counts },
      firstSecond,
    );
    const two = await createSale(
      db,
      context(w.a.id),
      m,
      { clientUuid: crypto.randomUUID(), items: [{ productId: p1 as string, qty: 5 }] },
      firstSecond,
    );
    expect([one.businessDate, two.businessDate]).toEqual([day1, day2]);

    const kpi = await createKpi(
      db,
      w.ctx,
      { name: 'Bulanan', metric: 'unit_terjual', period: 'MONTHLY', validFrom: '2026-01-01' },
      NOW,
    );
    await createTargets(
      db,
      w.ctx,
      {
        seriesId: kpi.seriesId,
        scope: 'ALL',
        baIds: [],
        outletIds: [],
        value: 100,
        weight: 1,
        capPct: 100,
        proportional: false,
      },
      NOW,
    );
    const june = at('2026-06-15', '12:00');
    const may = await attainmentFor(
      db,
      { period: 'MONTHLY', date: '2026-05-10' as BusinessDate, baId: w.a.id },
      june,
    );
    const jun = await attainmentFor(
      db,
      { period: 'MONTHLY', date: '2026-06-10' as BusinessDate, baId: w.a.id },
      june,
    );
    expect(may.rows[0]?.group.items[0]?.actual).toBe(2);
    expect(jun.rows[0]?.group.items[0]?.actual).toBe(5);
  });
});

describe('scope: the most specific target wins', () => {
  it('DA and outlet, then DA, then outlet, then everyone', async () => {
    const w = await world();
    for (const ba of [w.a, w.b, w.c])
      await sell(
        w,
        ba,
        ba === w.a ? w.o1.id : w.o2.id,
        ba === w.c ? '2026-05-10' : `2026-05-0${ba === w.a ? 4 : 5}`,
        [[[w.p1, 10]]],
      );
    // a also works at o2 on another day: that part is outside the DA and outlet target for o1
    await sell(w, w.a, w.o2.id, '2026-05-06', [[[w.p1, 7]]]);
    const kpi = await createKpi(
      db,
      w.ctx,
      { name: 'Unit', metric: 'unit_terjual', period: 'MONTHLY', validFrom: '2026-01-01' },
      NOW,
    );
    const common = { seriesId: kpi.seriesId, weight: 1, capPct: 100, proportional: false };
    await createTargets(
      db,
      w.ctx,
      { ...common, scope: 'ALL', baIds: [], outletIds: [], value: 100 },
      NOW,
    );
    await createTargets(
      db,
      w.ctx,
      { ...common, scope: 'OUTLET', baIds: [], outletIds: [w.o2.id], value: 50 },
      NOW,
    );
    await createTargets(
      db,
      w.ctx,
      { ...common, scope: 'BA', baIds: [w.b.id], outletIds: [], value: 20 },
      NOW,
    );
    await createTargets(
      db,
      w.ctx,
      { ...common, scope: 'BA_OUTLET', baIds: [w.a.id], outletIds: [w.o1.id], value: 5 },
      NOW,
    );

    const result = await attainmentFor(
      db,
      { period: 'MONTHLY', date: '2026-05-10' as BusinessDate, regionId: w.region.id },
      NOW,
    );
    const row = (ba: { id: string }) => result.rows.find((r) => r.baId === ba.id)?.group.items;
    expect(row(w.a)).toHaveLength(1);
    expect(row(w.a)?.[0]).toMatchObject({
      scope: 'BA_OUTLET',
      baseTarget: 5,
      actual: 10,
      outletName: w.o1.name,
    }); // only o1 counts
    expect(row(w.b)?.[0]).toMatchObject({ scope: 'BA', baseTarget: 20, actual: 10 });
    expect(row(w.c)?.[0]).toMatchObject({ scope: 'OUTLET', baseTarget: 50, actual: 10 }); // c worked at o2
  });

  it('creating a target for many DA at once, skipping those that already have one', async () => {
    const w = await world();
    const kpi = await createKpi(
      db,
      w.ctx,
      { name: 'Massal', metric: 'jumlah_transaksi', period: 'WEEKLY', validFrom: '2026-01-01' },
      NOW,
    );
    const input = {
      seriesId: kpi.seriesId,
      scope: 'BA' as const,
      baIds: [w.a.id, w.b.id, w.c.id],
      outletIds: [],
      value: 6,
      weight: 2,
      capPct: 120,
      proportional: true,
    };
    const first = await createTargets(db, w.ctx, input, NOW);
    expect(first.created).toHaveLength(3);
    expect(first.created.every((t) => t.weight === 2 && t.capPct === 120 && t.proportional)).toBe(
      true,
    );
    const second = await createTargets(
      db,
      w.ctx,
      { ...input, baIds: [w.a.id, w.manager.id].slice(0, 1).concat(w.b.id) },
      NOW,
    );
    expect(second.created).toHaveLength(0);
    expect(second.skipped).toHaveLength(2);
    const audit = await db.select().from(auditLog).where(eq(auditLog.action, 'target.created'));
    expect(audit.filter((a) => first.created.some((t) => t.id === a.entityId))).toHaveLength(3);
  });

  it('refuses nonsense: no destinations, unknown DA, ranges on the wrong KPI', async () => {
    const w = await world();
    const monthly = await createKpi(
      db,
      w.ctx,
      { name: 'Bulanan', metric: 'unit_terjual', period: 'MONTHLY', validFrom: '2026-01-01' },
      NOW,
    );
    const range = await createKpi(
      db,
      w.ctx,
      { name: 'Kampanye', metric: 'unit_terjual', period: 'RANGE', validFrom: '2026-01-01' },
      NOW,
    );
    const base = {
      seriesId: monthly.seriesId,
      scope: 'BA' as const,
      baIds: [],
      outletIds: [],
      value: 5,
      weight: 1,
      capPct: 100,
      proportional: false,
    };
    expect(await code(() => createTargets(db, w.ctx, base, NOW))).toBe('VALIDATION_FAILED');
    expect(
      await code(() => createTargets(db, w.ctx, { ...base, baIds: [w.manager.id] }, NOW)),
    ).toBe('VALIDATION_FAILED');
    expect(
      await code(() =>
        createTargets(
          db,
          w.ctx,
          { ...base, baIds: [w.a.id], rangeStart: '2026-05-01', rangeEnd: '2026-05-10' },
          NOW,
        ),
      ),
    ).toBe('VALIDATION_FAILED');
    expect(
      await code(() =>
        createTargets(db, w.ctx, { ...base, seriesId: range.seriesId, baIds: [w.a.id] }, NOW),
      ),
    ).toBe('VALIDATION_FAILED');
    expect(
      await code(() =>
        createTargets(
          db,
          w.ctx,
          {
            ...base,
            seriesId: range.seriesId,
            baIds: [w.a.id],
            rangeStart: '2026-05-10',
            rangeEnd: '2026-05-01',
          },
          NOW,
        ),
      ),
    ).toBe('VALIDATION_FAILED');
    expect(
      await code(() =>
        createTargets(db, w.ctx, { ...base, seriesId: crypto.randomUUID(), baIds: [w.a.id] }, NOW),
      ),
    ).toBe('NOT_FOUND');
  });

  it('a special date range KPI is measured over its range', async () => {
    const w = await world();
    await sell(w, w.a, w.o1.id, '2026-05-10', [[[w.p1, 4]]]);
    await sell(w, w.a, w.o1.id, '2026-05-12', [[[w.p1, 6]]]);
    await sell(w, w.a, w.o1.id, '2026-05-20', [[[w.p1, 100]]]); // outside the range
    const kpi = await createKpi(
      db,
      w.ctx,
      { name: 'Kampanye Mei', metric: 'unit_terjual', period: 'RANGE', validFrom: '2026-01-01' },
      NOW,
    );
    await createTargets(
      db,
      w.ctx,
      {
        seriesId: kpi.seriesId,
        scope: 'ALL',
        baIds: [],
        outletIds: [],
        value: 20,
        weight: 1,
        capPct: 100,
        proportional: false,
        rangeStart: '2026-05-10',
        rangeEnd: '2026-05-15',
      },
      NOW,
    );
    const during = await performanceFor(db, w.a.id, at('2026-05-12', '18:00'));
    expect(during.ranges.items[0]).toMatchObject({
      actual: 10,
      windowStart: '2026-05-10',
      windowEnd: '2026-05-15',
    });
    const after = await performanceFor(db, w.a.id, NOW);
    expect(after.ranges.items).toEqual([]); // today (the 20th) is outside the range
  });
});

describe('versions: a change never rewrites a period that already ended', () => {
  async function setup() {
    const w = await world();
    await sell(w, w.a, w.o1.id, '2026-04-10', [[[w.p1, 30]]]);
    await sell(w, w.a, w.o1.id, '2026-05-10', [[[w.p1, 30]]]);
    const kpi = await createKpi(
      db,
      w.ctx,
      { name: 'Versi', metric: 'unit_terjual', period: 'MONTHLY', validFrom: '2026-01-01' },
      at('2026-01-01', '09:00'),
    );
    const created = await createTargets(
      db,
      w.ctx,
      {
        seriesId: kpi.seriesId,
        scope: 'ALL',
        baIds: [],
        outletIds: [],
        value: 100,
        weight: 1,
        capPct: 100,
        proportional: false,
        validFrom: '2026-01-01',
      },
      at('2026-01-01', '09:00'),
    );
    return { w, kpi, target: created.created[0] as NonNullable<(typeof created.created)[0]> };
  }
  const pct = async (w: World, date: string, today: string) =>
    (
      await attainmentFor(
        db,
        { period: 'MONTHLY', date: date as BusinessDate, baId: w.a.id },
        at(today, '12:00'),
      )
    ).rows[0]?.group.items[0]?.pct;

  it('changing a target from today leaves April and earlier months exactly as they were', async () => {
    const { w, target } = await setup();
    const aprilBefore = await pct(w, '2026-04-15', '2026-05-14');
    const mayBefore = await pct(w, '2026-05-15', '2026-05-14');
    expect([aprilBefore, mayBefore]).toEqual([30, 30]);

    const changed = await patchTarget(
      db,
      w.ctx,
      target.id,
      { value: 20 },
      at('2026-05-15', '09:00'),
    );
    expect(changed.validFrom).toBe('2026-05-15');
    expect(changed.value).toBe(20);

    expect(await pct(w, '2026-04-15', '2026-05-16')).toBe(aprilBefore); // unchanged
    expect(await pct(w, '2026-05-15', '2026-05-16')).toBe(150); // the running month uses the new target
    expect(await pct(w, '2026-05-15', '2026-06-20')).toBe(150); // and so does May once it has ended
    expect(await pct(w, '2026-04-15', '2026-06-20')).toBe(aprilBefore); // April stays

    const history = await kpiHistory(db, target.seriesId);
    expect(history.targets.map((t) => [t.value, t.validFrom, t.validTo])).toEqual([
      [100, '2026-01-01', '2026-05-15'],
      [20, '2026-05-15', null],
    ]);
  });

  it('changing the KPI itself keeps the old definition for old periods', async () => {
    const { w, kpi } = await setup();
    await patchKpi(
      db,
      w.ctx,
      kpi.seriesId,
      { name: 'Versi Baru', metric: 'jumlah_transaksi', effectiveFrom: '2026-05-01' },
      at('2026-05-01', '09:00'),
    );
    const april = (
      await attainmentFor(
        db,
        { period: 'MONTHLY', date: '2026-04-15' as BusinessDate, baId: w.a.id },
        at('2026-05-20', '12:00'),
      )
    ).rows[0]?.group.items[0];
    const may = (
      await attainmentFor(
        db,
        { period: 'MONTHLY', date: '2026-05-15' as BusinessDate, baId: w.a.id },
        at('2026-05-20', '12:00'),
      )
    ).rows[0]?.group.items[0];
    expect(april).toMatchObject({ kpiName: 'Versi', metric: 'unit_terjual', actual: 30 });
    expect(may).toMatchObject({ kpiName: 'Versi Baru', metric: 'jumlah_transaksi', actual: 1 });
    const history = await kpiHistory(db, kpi.seriesId);
    expect(history.versions).toHaveLength(2);
    expect((await getKpi(db, kpi.seriesId, at('2026-05-20', '12:00'))).name).toBe('Versi Baru');
  });

  it('a change dated in the past needs the explicit retroactive option and a reason, and is audited', async () => {
    const { w, target } = await setup();
    const now = at('2026-05-20', '10:00');
    expect(
      await code(() =>
        patchTarget(db, w.ctx, target.id, { value: 50, effectiveFrom: '2026-05-01' }, now),
      ),
    ).toBe('VALIDATION_FAILED');
    expect(
      await code(() =>
        patchTarget(
          db,
          w.ctx,
          target.id,
          { value: 50, effectiveFrom: '2026-05-01', retroactive: true },
          now,
        ),
      ),
    ).toBe('VALIDATION_FAILED');
    expect(
      await code(() =>
        patchTarget(
          db,
          w.ctx,
          target.id,
          {
            value: 50,
            effectiveFrom: '2025-12-01',
            retroactive: true,
            reason: 'sebelum versi ini',
          },
          now,
        ),
      ),
    ).toBe('VALIDATION_FAILED');
    const done = await patchTarget(
      db,
      w.ctx,
      target.id,
      { value: 50, effectiveFrom: '2026-05-01', retroactive: true, reason: 'target salah ketik' },
      now,
    );
    expect(done).toMatchObject({ value: 50, validFrom: '2026-05-01' });
    expect(await pct(w, '2026-05-15', '2026-05-20')).toBe(60);
    expect(await pct(w, '2026-04-15', '2026-05-20')).toBe(30); // before the correction date: not touched
    const audit = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, 'target.updated_retroactive'));
    expect(
      audit.some((a) => a.reason === 'target salah ketik' && a.actorUserId === w.manager.id),
    ).toBe(true);
  });

  it('editing on the day a version starts changes it in place, not a version per click', async () => {
    const { w, target } = await setup();
    const first = await patchTarget(
      db,
      w.ctx,
      target.id,
      { value: 40, effectiveFrom: '2026-01-01', retroactive: true, reason: 'koreksi awal' },
      at('2026-01-02', '09:00'),
    );
    expect(first.id).toBe(target.id);
    expect((await kpiHistory(db, target.seriesId)).targets).toHaveLength(1);
  });

  it('only the current version of a target can be changed', async () => {
    const { w, target } = await setup();
    await patchTarget(db, w.ctx, target.id, { value: 20 }, at('2026-05-15', '09:00'));
    expect(
      await code(() => patchTarget(db, w.ctx, target.id, { value: 99 }, at('2026-05-16', '09:00'))),
    ).toBe('CONFLICT');
  });

  it('switching a KPI off ends its targets too; earlier periods keep their result', async () => {
    const { w, kpi } = await setup();
    await deactivateKpi(
      db,
      w.ctx,
      kpi.seriesId,
      { effectiveFrom: '2026-05-15' },
      at('2026-05-15', '09:00'),
    );
    const april = (
      await attainmentFor(
        db,
        { period: 'MONTHLY', date: '2026-04-15' as BusinessDate, baId: w.a.id },
        at('2026-06-20', '12:00'),
      )
    ).rows[0]?.group.items;
    const june = (
      await attainmentFor(
        db,
        { period: 'MONTHLY', date: '2026-06-15' as BusinessDate, baId: w.a.id },
        at('2026-06-20', '12:00'),
      )
    ).rows[0]?.group.items;
    expect(april).toHaveLength(1);
    expect(june).toEqual([]);
    expect(
      (await listKpis(db, false, at('2026-06-20', '12:00'))).some(
        (k) => k.seriesId === kpi.seriesId,
      ),
    ).toBe(false);
    const inactive = (await listKpis(db, true, at('2026-06-20', '12:00'))).find(
      (k) => k.seriesId === kpi.seriesId,
    );
    expect(inactive).toMatchObject({ isActive: false });
    expect(
      await code(() => deactivateKpi(db, w.ctx, kpi.seriesId, {}, at('2026-06-20', '12:00'))),
    ).toBe('NOT_FOUND');
  });

  it('a single target can be switched off from a date', async () => {
    const { w, target } = await setup();
    await deactivateTarget(db, w.ctx, target.id, {}, at('2026-05-15', '09:00'));
    expect(await pct(w, '2026-06-15', '2026-06-20')).toBeUndefined();
    expect(await pct(w, '2026-04-15', '2026-06-20')).toBe(30);
  });

  it('the period type of a KPI cannot be swapped with a date range', async () => {
    const { w, kpi } = await setup();
    expect(await code(() => patchKpi(db, w.ctx, kpi.seriesId, { period: 'RANGE' }, NOW))).toBe(
      'VALIDATION_FAILED',
    );
    expect(
      await code(() => patchKpi(db, w.ctx, kpi.seriesId, { metric: 'unit_terjual_per_sku' }, NOW)),
    ).toBe('VALIDATION_FAILED');
  });
});

describe('days off and the proportional option', () => {
  it('scales the target by the DA own days off, and un-marking restores it', async () => {
    const w = await world();
    await sell(w, w.a, w.o1.id, '2026-05-04', [[[w.p1, 15]]]);
    await sell(w, w.b, w.o2.id, '2026-05-04', [[[w.p1, 15]]]);
    const kpi = await createKpi(
      db,
      w.ctx,
      { name: 'Prop', metric: 'unit_terjual', period: 'MONTHLY', validFrom: '2026-01-01' },
      NOW,
    );
    await createTargets(
      db,
      w.ctx,
      {
        seriesId: kpi.seriesId,
        scope: 'ALL',
        baIds: [],
        outletIds: [],
        value: 31,
        weight: 1,
        capPct: 100,
        proportional: true,
      },
      NOW,
    );
    const target = async (ba: { id: string }) =>
      (
        await attainmentFor(
          db,
          { period: 'MONTHLY', date: '2026-05-10' as BusinessDate, baId: ba.id },
          NOW,
        )
      ).rows[0]?.group.items[0];

    expect((await target(w.a))?.target).toBe(31);
    const marked = await markNonWorking(db, w.ctx, {
      baIds: [w.a.id],
      from: '2026-05-20',
      to: '2026-05-26',
      reason: 'cuti tahunan',
    });
    expect(marked).toMatchObject({ created: 7, existing: 0, overridden: 0, retroactive: true });
    expect((await target(w.a))?.target).toBeCloseTo((31 * 24) / 31);
    expect((await target(w.a))?.nonWorkingDays).toBe(7);
    expect((await target(w.b))?.target).toBe(31); // somebody else's leave changes nothing for b

    const again = await markNonWorking(db, w.ctx, {
      baIds: [w.a.id],
      from: '2026-05-25',
      to: '2026-05-27',
      reason: 'cuti lagi',
    });
    expect(again).toMatchObject({ created: 1, existing: 2 });

    const rows = await db
      .select()
      .from(nonWorkingDays)
      .where(and(eq(nonWorkingDays.baId, w.a.id)));
    for (const row of rows) await unmarkNonWorking(db, w.ctx, row.id);
    expect((await target(w.a))?.target).toBe(31);
    expect(await code(() => unmarkNonWorking(db, w.ctx, crypto.randomUUID()))).toBe('NOT_FOUND');
  });

  it('a month with every day off leaves nothing to score', async () => {
    const w = await world();
    const kpi = await createKpi(
      db,
      w.ctx,
      { name: 'Libur', metric: 'unit_terjual', period: 'WEEKLY', validFrom: '2026-01-01' },
      NOW,
    );
    await createTargets(
      db,
      w.ctx,
      {
        seriesId: kpi.seriesId,
        scope: 'ALL',
        baIds: [],
        outletIds: [],
        value: 10,
        weight: 1,
        capPct: 100,
        proportional: true,
      },
      NOW,
    );
    await markNonWorking(db, w.ctx, {
      baIds: [w.a.id],
      from: '2026-05-18',
      to: '2026-05-24',
      reason: 'cuti bersama',
    });
    const row = (
      await attainmentFor(
        db,
        { period: 'WEEKLY', date: '2026-05-20' as BusinessDate, baId: w.a.id },
        NOW,
      )
    ).rows[0];
    expect(row?.group.items[0]).toMatchObject({ target: null, pct: null, status: null });
    expect(row?.group.score).toBeNull();
  });

  it('validates the range of days off', async () => {
    const w = await world();
    expect(
      await code(() =>
        markNonWorking(db, w.ctx, {
          baIds: [w.a.id],
          from: '2026-05-10',
          to: '2026-05-01',
          reason: 'alasan jelas',
        }),
      ),
    ).toBe('VALIDATION_FAILED');
    expect(
      await code(() =>
        markNonWorking(db, w.ctx, {
          baIds: [w.a.id],
          from: '2026-01-01',
          to: '2026-12-31',
          reason: 'alasan jelas',
        }),
      ),
    ).toBe('VALIDATION_FAILED');
    expect(
      await code(() =>
        markNonWorking(db, w.ctx, {
          baIds: [w.manager.id],
          from: '2026-05-10',
          to: '2026-05-11',
          reason: 'alasan jelas',
        }),
      ),
    ).toBe('VALIDATION_FAILED');
  });
});

describe('status colours and the DA view', () => {
  it('follow the thresholds in the settings', async () => {
    const w = await world();
    await sell(w, w.a, w.o1.id, '2026-05-04', [[[w.p1, 80]]]);
    const kpi = await createKpi(
      db,
      w.ctx,
      { name: 'Warna', metric: 'unit_terjual', period: 'MONTHLY', validFrom: '2026-01-01' },
      NOW,
    );
    await createTargets(
      db,
      w.ctx,
      {
        seriesId: kpi.seriesId,
        scope: 'ALL',
        baIds: [],
        outletIds: [],
        value: 100,
        weight: 1,
        capPct: 100,
        proportional: false,
      },
      NOW,
    );
    const status = async () => (await performanceFor(db, w.a.id, NOW)).monthly.items[0]?.status;
    try {
      expect(await status()).toBe('yellow'); // 80 percent: from 70 to below 100
      await updateSettings(db, w.ctx, { status_red_below: 90 }, 'MANAGER');
      expect(await status()).toBe('red');
      await updateSettings(db, w.ctx, { status_red_below: 50, status_green_from: 80 }, 'MANAGER');
      expect(await status()).toBe('green'); // exactly 80
      expect((await performanceFor(db, w.a.id, NOW)).thresholds).toEqual({
        redBelow: 50,
        greenFrom: 80,
      });
    } finally {
      await updateSettings(db, w.ctx, { status_red_below: 70, status_green_from: 100 }, 'MANAGER');
    }
    const crossed = await code(() =>
      updateSettings(db, w.ctx, { status_red_below: 120 }, 'MANAGER'),
    );
    expect(crossed).toBe('VALIDATION_FAILED');
  });

  it('a DA sees only their own figures through the API, and cannot read the dashboard views', async () => {
    const w = await world();
    await sell(w, w.a, w.o1.id, '2026-05-04', [[[w.p1, 10]]]);
    await sell(w, w.b, w.o2.id, '2026-05-04', [[[w.p1, 40]]]);
    const kpi = await createKpi(
      db,
      w.ctx,
      { name: 'Pribadi', metric: 'unit_terjual', period: 'MONTHLY', validFrom: '2026-01-01' },
      NOW,
    );
    await createTargets(
      db,
      w.ctx,
      {
        seriesId: kpi.seriesId,
        scope: 'ALL',
        baIds: [],
        outletIds: [],
        value: 100,
        weight: 1,
        capPct: 100,
        proportional: false,
      },
      NOW,
    );

    const mine = await performanceFor(db, w.a.id, NOW);
    const text = JSON.stringify(mine);
    expect(mine.monthly.items[0]?.actual).toBe(10);
    expect(text).not.toContain(w.b.id);
    expect(text).not.toContain(w.b.username);

    const response = await call('GET', '/performance', { cookie: await sessionCookie(db, w.a) });
    expect(response.status).toBe(200);
    expect(Object.keys(response.body).sort()).toEqual([
      'businessDate',
      'daily',
      'monthly',
      'ranges',
      'thresholds',
      'weekly',
    ]);
    expect(
      (
        await call('GET', '/attainment', {
          cookie: await sessionCookie(db, w.a),
          query: { period: 'MONTHLY', date: '2026-05-10' },
        })
      ).status,
    ).toBe(403);
  });

  it('every KPI and target change is audited', async () => {
    const w = await world();
    const kpi = await createKpi(
      db,
      w.ctx,
      { name: 'Jejak', metric: 'unit_terjual', period: 'DAILY', validFrom: '2026-01-01' },
      NOW,
    );
    await patchKpi(db, w.ctx, kpi.seriesId, { name: 'Jejak 2', effectiveFrom: '2026-05-20' }, NOW);
    await deactivateKpi(db, w.ctx, kpi.seriesId, { effectiveFrom: '2026-05-21' }, NOW);
    const rows = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entityId, kpi.seriesId), eq(auditLog.entityType, 'kpi')));
    expect(rows.map((r) => r.action).sort()).toEqual([
      'kpi.created',
      'kpi.deactivated',
      'kpi.updated',
    ]);
    const open = await db.select().from(shifts).where(isNull(shifts.closedAt));
    expect(open).toBeDefined();
    const used = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(sales)
      .innerJoin(saleItems, eq(saleItems.saleId, sales.id));
    expect(used).toBeDefined();
  });
});
