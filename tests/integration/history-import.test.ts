import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import type { DaPlan, DaShiftPlan } from '../../src/domain/history/da';
import type { SpvPlan } from '../../src/domain/history/spv';
import { newId } from '../../src/server/db/ids';
import { anomalyFlags, products } from '../../src/server/db/schema';
import {
  type HistoryImportInput,
  importHistory,
  settleHistoryAnomalies,
} from '../../src/server/services/history-import';
import { ensureScorecardDefaults } from '../../src/server/services/scorecards';
import { configureApi, makeUser } from './api-helpers';
import { createBa, createOutlet, createRegion } from './fixtures';
import { openConnections } from './helpers';

const conns = openConnections();
const { appDb: db, migratorSql } = conns;
beforeAll(configureApi);

// History dates in 2020 keep this test away from the alerts of every other test file.
const DAY = '2020-03-10';
const OFF_DAY = '2020-03-11';
const GO_LIVE = '2020-04-01';

/** The first row of a query result, failing loudly when there is none. */
function one<T>(rows: readonly T[]): T {
  const row = rows[0];
  if (!row) throw new Error('expected one row');
  return row;
}

async function world() {
  const tag = randomBytes(3).toString('hex');
  const region = await createRegion(db);
  const outlet = await createOutlet(db, region.id, { name: `GUARD HISTORI ${tag}` });
  const ba = await createBa(db, region.id);
  const importer = await makeUser(db, { role: 'MANAGER' });
  const spv = await makeUser(db, { role: 'SPV' });
  const skuA = `HIST A ${tag}`;
  const skuB = `HIST B ${tag}`;
  await db.insert(products).values([
    { id: newId(), range: 'HIST', name: skuA, guardianName: skuA, channel: 'RETAIL' },
    { id: newId(), range: 'HIST', name: skuB, guardianName: skuB, channel: 'RETAIL' },
  ]);
  const shift: DaShiftPlan = {
    sourceRow: 2,
    submittedAt: new Date(`${DAY}T12:00:00Z`),
    businessDate: DAY,
    baUsername: ba.username,
    outletName: outlet.name,
    workShift: 'PAGI',
    openedAt: new Date(`${DAY}T01:00:00Z`),
    closedAt: new Date(`${DAY}T10:00:00Z`),
    saleAt: new Date(`${DAY}T05:30:00Z`),
    sold: [{ sku: skuA, qty: 2 }],
    opening: [
      { sku: skuA, qty: 7 },
      { sku: skuB, qty: 4 },
    ],
    closing: [
      { sku: skuA, qty: 5 },
      { sku: skuB, qty: 4 },
    ],
    traffic: { visitors: 20, approached: 8, browsing: 0, note: 'Data history' },
    stockOutNote: null,
    competitorActivity: 'LRP GWP',
    competitorTags: ['LRP:GWP'],
    late: false,
    reportedTransactions: 2,
    flags: [],
  };
  const da: DaPlan = {
    shifts: [shift],
    offDays: [{ sourceRow: 3, businessDate: OFF_DAY, baUsername: ba.username, reason: 'Sakit' }],
    outcomes: [],
    emptyRows: 0,
    unmappedProducts: [],
  };
  const spvPlan: SpvPlan = {
    visits: [
      {
        sourceRow: 2,
        capturedAt: new Date(`${DAY}T04:00:00Z`),
        businessDate: DAY,
        outletName: outlet.name,
        answers: {
          planogram_sesuai: 'YA',
          header_logo: 'TIDAK',
          hero_eye_level: 'YA',
          price_tag: 'YA',
          tester_tersedia: 'YA',
          stok_lengkap: 'TIDAK',
          ada_promosi: 'TIDAK',
          catatan_planogram: 'Tautan foto planogram (data history): https://drive.example/x',
          sales_kompetitor: { LRP: '>40 jt' },
        },
        stock: [{ sku: skuA, qty: 3 }],
        tier: 'Tier A',
        flags: [],
      },
    ],
    outcomes: [],
    emptyRows: 0,
  };
  const input: HistoryImportInput = {
    da,
    spv: spvPlan,
    importerUsername: importer.username,
    spvUsername: spv.username,
    goLive: GO_LIVE,
    files: { da: 'da.xlsx', spv: 'spv.xlsx' },
    batchId: `test-${tag}`,
    now: new Date(),
  };
  return { input, ba, outlet, skuA };
}

async function countOf(table: string): Promise<number> {
  const [row] = await migratorSql.unsafe(`select count(*)::int as n from ${table}`);
  return row?.n as number;
}

describe('history import', () => {
  it('writes the plan once, keeps real times, and sends nothing to anybody', async () => {
    await ensureScorecardDefaults(db);
    const { input, ba, outlet } = await world();
    const notificationsBefore = await countOf('notification_log');

    const check = await importHistory(db, input, false);
    expect(check.applied).toBe(false);
    expect(check.missing).toEqual([]);
    expect(check.created).toMatchObject({
      shifts: 1,
      stockCounts: 4,
      sales: 1,
      saleItems: 1,
      trafficReports: 1,
      nonWorkingDays: 1,
      scorecards: 1,
      stockVisits: 1,
      tierValues: 1,
    });
    // a check writes nothing
    expect(
      await migratorSql`select 1 from shifts where ba_id = ${ba.id} and business_date = ${DAY}`,
    ).toHaveLength(0);

    const done = await importHistory(db, input, true);
    expect(done.applied).toBe(true);
    expect(done.created.shifts).toBe(1);

    const shift = one(
      await migratorSql`
      select status, work_shift, opened_at, closed_at, is_dummy from shifts
      where ba_id = ${ba.id} and business_date = ${DAY}`,
    );
    expect(shift).toMatchObject({ status: 'CLOSED', work_shift: 'PAGI', is_dummy: false });
    expect((shift.closed_at as Date).toISOString()).toBe(`${DAY}T10:00:00.000Z`);

    const sale = one(
      await migratorSql`
      select s.occurred_at, s.server_time, c.declined from sales s
      join sale_customers c on c.sale_id = s.id where s.ba_id = ${ba.id}`,
    );
    expect(sale.declined).toBe(true);
    expect((sale.occurred_at as Date).toISOString()).toBe(`${DAY}T05:30:00.000Z`);
    expect((sale.server_time as Date).toISOString()).toBe(`${DAY}T05:30:00.000Z`);

    const counts = await migratorSql`
      select kind, count(*)::int as n from stock_counts
      where shift_id = (select id from shifts where ba_id = ${ba.id}) group by kind order by kind`;
    expect(counts.map((r) => [r.kind, r.n])).toEqual([
      ['BUKA', 2],
      ['TUTUP', 2],
    ]);

    const card = one(
      await migratorSql`
      select yes_count, yes_total, photo_count, late, recorded_at, captured_at from scorecards
      where outlet_id = ${outlet.id}`,
    );
    expect(card).toMatchObject({ yes_count: 4, yes_total: 7, photo_count: 0, late: false });
    expect((card.recorded_at as Date).getTime()).toBe((card.captured_at as Date).getTime());

    const audit = await migratorSql`
      select action from audit_log where action like 'history.%' and request_id = ${`history:${input.batchId}`}`;
    expect(audit.length).toBeGreaterThanOrEqual(5);

    // nothing was sent and nothing was queued for sending
    expect(await countOf('notification_log')).toBe(notificationsBefore);
  });

  it('is idempotent: the second run adds nothing', async () => {
    await ensureScorecardDefaults(db);
    const { input } = await world();
    await importHistory(db, input, true);
    const again = await importHistory(db, input, true);
    expect(again.created).toMatchObject({
      shifts: 0,
      sales: 0,
      trafficReports: 0,
      nonWorkingDays: 0,
      scorecards: 0,
      stockVisits: 0,
      tierValues: 0,
    });
    expect(again.alreadyThere).toEqual({
      shifts: 1,
      scorecards: 1,
      stockVisits: 1,
      nonWorkingDays: 1,
    });
  });

  it('stops before writing when a name is unknown', async () => {
    await ensureScorecardDefaults(db);
    const { input } = await world();
    const broken: HistoryImportInput = {
      ...input,
      da: {
        ...input.da,
        shifts: input.da.shifts.map((s) => ({ ...s, outletName: 'GUARD TIDAK ADA' })),
      },
    };
    const check = await importHistory(db, broken, false);
    expect(check.missing).toEqual([{ kind: 'outlet', name: 'GUARD TIDAK ADA' }]);
    await expect(importHistory(db, broken, true)).rejects.toThrow(/missing/);
  });

  it('closes the alerts of history and leaves the live ones alone', async () => {
    await ensureScorecardDefaults(db);
    const { input, ba } = await world();
    await importHistory(db, input, true);
    const result = await settleHistoryAnomalies(db, {
      from: DAY,
      goLive: GO_LIVE,
      batchId: input.batchId,
      actorUserId: null,
      now: new Date(),
    });
    expect(result.checked).toBeGreaterThanOrEqual(1);
    const flags = await db
      .select({ status: anomalyFlags.status, date: anomalyFlags.businessDate })
      .from(anomalyFlags)
      .where(eq(anomalyFlags.baId, ba.id));
    for (const flag of flags) expect(flag.status).not.toBe('BARU');
  });
});
