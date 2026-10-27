import { eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, businessDateOf } from '../../src/domain/dates';
import { anomalyFlags, nonWorkingDays, sales, users } from '../../src/server/db/schema';
import { seedProducts } from '../../src/server/seed/base';
import { seedDummy } from '../../src/server/seed/dummy';
import { purgeDummy } from '../../src/server/seed/purge';
import { recomputeRange } from '../../src/server/services/anomalies';
import { configureApi, makeUser } from './api-helpers';
import {
  createBa,
  createOutlet,
  createProducts,
  createRegion,
  rawSale,
  rawShift,
} from './fixtures';
import { openConnections } from './helpers';

const conns = openConnections();
const { appDb: db, migratorSql } = conns;
beforeAll(configureApi);

const tables = [
  'users',
  'regions',
  'outlets',
  'shifts',
  'stock_counts',
  'sales',
  'sale_items',
  'kpi_definitions',
  'targets',
  'non_working_days',
  'anomaly_flags',
  'audit_log',
  'sessions',
];
async function counts(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of tables) {
    const [row] = await migratorSql.unsafe(`select count(*)::int as n from ${t}`);
    out[t] = row?.n as number;
  }
  return out;
}

describe('demo data', () => {
  it('loads a realistic history, plants anomalies, and purges to exactly the state before', async () => {
    // some real data that must survive
    await seedProducts(db);
    const region = await createRegion(db);
    const outlet = await createOutlet(db, region.id);
    const ba = await createBa(db, region.id);
    const manager = await makeUser(db, { role: 'MANAGER' });
    const [product] = await createProducts(db, 1);
    const shiftId = await rawShift(db, { baId: ba.id, outletId: outlet.id, date: '2026-01-05' });
    await rawSale(db, {
      shiftId,
      baId: ba.id,
      outletId: outlet.id,
      date: '2026-01-05',
      at: new Date('2026-01-05T05:00:00Z'),
      items: [[product as string, 3]],
    });
    // Seeding recomputes anomaly flags for every work day in its window, and that includes real
    // work days other test files left behind. Do that now, so the snapshot already has them.
    const now = new Date();
    await recomputeRange(db, addDays(businessDateOf(now), -40), businessDateOf(now), now);
    const before = await counts();

    const summary = await seedDummy(db, { days: 40, fastPasswords: true });
    expect(summary).toMatchObject({ users: 13, regions: 10, outlets: 25 });
    expect(summary.sales).toBeGreaterThan(1000);
    expect(summary.shifts).toBeGreaterThan(200);
    const after = await counts();
    expect(after.users).toBe((before.users as number) + 13);

    // 1 SPV, 2 Managers, 10 BAs, all flagged and with a region each
    const dummies = await db.select().from(users).where(eq(users.isDummy, true));
    expect(dummies.filter((u) => u.role === 'MANAGER')).toHaveLength(2);
    expect(dummies.filter((u) => u.role === 'SPV')).toHaveLength(1);
    expect(dummies.filter((u) => u.role === 'BA')).toHaveLength(10);
    expect(dummies.filter((u) => u.role !== 'BA').every((u) => u.totpEnabledAt !== null)).toBe(
      true,
    );

    // weekends sell more than weekdays
    const [shape] = await migratorSql`
      select
        avg(units) filter (where extract(isodow from d) >= 6)::float as weekend,
        avg(units) filter (where extract(isodow from d) <= 4)::float as weekday
      from (select s.business_date as d, sum(i.qty) as units
            from sales s join sale_items i on i.sale_id = s.id
            where s.is_dummy and s.voided_at is null group by s.business_date, s.ba_id) t`;
    expect(shape?.weekend).toBeGreaterThan(shape?.weekday as number);

    // some days off exist and nobody has a shift on their own days off
    const off = await db.select().from(nonWorkingDays).where(eq(nonWorkingDays.isDummy, true));
    expect(off.length).toBeGreaterThan(10);
    const [clash] = await migratorSql`
      select count(*)::int as n from shifts s join non_working_days n on n.ba_id = s.ba_id and n.business_date = s.business_date where s.is_dummy`;
    expect(clash?.n).toBe(0);

    // a few voided sales, and the planted anomalies show up as flags
    const [voided] =
      await migratorSql`select count(*)::int as n from sales where is_dummy and voided_at is not null`;
    expect(voided?.n).toBeGreaterThan(0);
    const kinds = new Set(
      (
        await db
          .select({ kind: anomalyFlags.kind })
          .from(anomalyFlags)
          .where(eq(anomalyFlags.isDummy, true))
      ).map((r) => r.kind),
    );
    for (const kind of [
      'STOK_BERTAMBAH',
      'KLAIM_MELEBIHI_SELISIH',
      'TRANSAKSI_BERUNTUN',
      'DI_LUAR_JAM',
      'SINKRON_TERTUNDA',
      'HARI_TIDAK_DITUTUP',
    ]) {
      expect(kinds.has(kind as never), kind).toBe(true);
    }

    // seeding twice is refused; purging twice is harmless
    await expect(seedDummy(db, { days: 5, fastPasswords: true })).rejects.toThrow(/purge:dummy/);
    expect(await purgeDummy(migratorSql, { dryRun: true })).toMatchObject({
      users: 13,
      outlets: 25,
      regions: 10,
    });
    expect((await counts()).users).toBe(after.users);

    const removed = await purgeDummy(migratorSql);
    expect(removed.users).toBe(13);
    expect(removed.sales).toBe(summary.sales);
    expect(removed.shifts).toBe(summary.shifts);
    expect(await counts()).toEqual(before); // exactly as it was, including audit_log and sessions
    expect(await purgeDummy(migratorSql)).toMatchObject({ users: 0, sales: 0, shifts: 0 });

    // the real rows are still there
    const [real] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(sales)
      .where(eq(sales.shiftId, shiftId));
    expect(real?.n).toBe(1);
    expect((await db.select().from(users).where(eq(users.id, manager.id))).length).toBe(1);
  });

  it('the application role cannot purge', async () => {
    const { appSql } = conns;
    await expect(purgeDummy(appSql)).rejects.toMatchObject({ code: '42501' });
  });
});
