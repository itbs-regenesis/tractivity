import { randomBytes } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { businessDateOf } from '../../src/domain/dates';
import { readNameMap } from '../../src/domain/history/common';
import type { DaPlan, DaShiftPlan } from '../../src/domain/history/da';
import { planSalesReport } from '../../src/domain/history/sales-report';
import type { SpvPlan } from '../../src/domain/history/spv';
import { newId } from '../../src/server/db/ids';
import {
  anomalyFlags,
  products,
  pushSubscriptions,
  saleItems,
  sales,
  shifts,
} from '../../src/server/db/schema';
import {
  type HistoryImportInput,
  importHistory,
  plannedSaleValue,
  settleHistoryAnomalies,
} from '../../src/server/services/history-import';
import { runNotificationJob, type Sender } from '../../src/server/services/notifications';
import { correctSale } from '../../src/server/services/sales';
import { ensureScorecardDefaults } from '../../src/server/services/scorecards';
import { configureApi, makeUser } from './api-helpers';
import { actorOf, context, createBa, createOutlet, createRegion } from './fixtures';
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
    // inactive: the import does not care, and the shared count list must stay short
    {
      id: newId(),
      range: 'HIST',
      name: skuA,
      guardianName: skuA,
      channel: 'RETAIL',
      isActive: false,
    },
    {
      id: newId(),
      range: 'HIST',
      name: skuB,
      guardianName: skuB,
      channel: 'RETAIL',
      isActive: false,
    },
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

  it('finds a store and a product by OUR name, and by the Guardian name when there is no Regenesis name (R13)', async () => {
    await ensureScorecardDefaults(db);
    const { input, outlet, skuA } = await world();
    // the store and the product get Regenesis names; the forms use those
    const tag = randomBytes(3).toString('hex');
    const ourStore = `Toko Kita ${tag}`;
    const ourSku = `Produk Kita ${tag}`;
    await migratorSql`update outlets set name = ${ourStore}, guardian_name = ${outlet.name} where id = ${outlet.id}`;
    await migratorSql`update products set name = ${ourSku} where name = ${skuA}`;
    const ours = {
      ...input,
      da: {
        ...input.da,
        shifts: input.da.shifts.map((x) => ({
          ...x,
          outletName: ourStore,
          sold: x.sold.map((l) => ({ ...l, sku: ourSku })),
          opening: x.opening.map((l) => (l.sku === skuA ? { ...l, sku: ourSku } : l)),
          closing: x.closing.map((l) => (l.sku === skuA ? { ...l, sku: ourSku } : l)),
        })),
      },
      spv: {
        ...input.spv,
        visits: input.spv.visits.map((v) => ({
          ...v,
          outletName: ourStore,
          stock: v.stock.map((l) => ({ ...l, sku: ourSku })),
        })),
      },
    };
    expect((await importHistory(db, ours, false)).missing).toEqual([]);

    // the Guardian names of the same store and product still resolve (the fallback)
    const guardian = {
      ...ours,
      da: {
        ...ours.da,
        shifts: ours.da.shifts.map((x) => ({
          ...x,
          outletName: outlet.name,
          sold: x.sold.map((l) => ({ ...l, sku: skuA })),
          opening: x.opening.map((l) => (l.sku === ourSku ? { ...l, sku: skuA } : l)),
          closing: x.closing.map((l) => (l.sku === ourSku ? { ...l, sku: skuA } : l)),
        })),
      },
      spv: {
        ...ours.spv,
        visits: ours.spv.visits.map((v) => ({
          ...v,
          outletName: outlet.name,
          stock: v.stock.map((l) => ({ ...l, sku: skuA })),
        })),
      },
    };
    expect((await importHistory(db, guardian, false)).missing).toEqual([]);

    // a name nobody has stays missing and blocks the run
    const unknown = {
      ...ours,
      da: {
        ...ours.da,
        shifts: ours.da.shifts.map((x) => ({ ...x, outletName: 'TOKO TANPA NAMA' })),
      },
    };
    expect((await importHistory(db, unknown, false)).missing).toEqual([
      { kind: 'outlet', name: 'TOKO TANPA NAMA' },
    ]);
  });

  it('imports an OFF row as a day off only, never as a work day, whatever numbers the form carried', async () => {
    await ensureScorecardDefaults(db);
    const { input, ba } = await world();
    const report = await importHistory(db, input, true);
    expect(report.created.nonWorkingDays).toBe(1);
    const rows =
      await migratorSql`select reason from non_working_days where ba_id = ${ba.id} and business_date = ${OFF_DAY}`;
    expect(rows).toHaveLength(1);
    const shiftOnOffDay =
      await migratorSql`select count(*)::int as n from shifts where ba_id = ${ba.id} and business_date = ${OFF_DAY}`;
    expect(shiftOnOffDay[0]?.n).toBe(0);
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

  it('after the import and the settling, the notification job sends nothing: no alert, no scorecard, no reminder (R14)', async () => {
    await ensureScorecardDefaults(db);
    const { input, ba } = await world();
    // a supervisor with a device who would hear about anything new
    const staff = await makeUser(db, { role: 'SPV' });
    await db.insert(pushSubscriptions).values({
      id: newId(),
      userId: staff.id,
      endpoint: `https://push.example.test/${newId()}`,
      p256dh: 'p'.repeat(40),
      auth: 'a'.repeat(16),
    });
    const logBefore = await countOf('notification_log');
    // alerts that earlier test files left unread would be announced too; this test is about history
    await migratorSql`update anomaly_flags set status = 'ABAIKAN' where status = 'BARU'`;

    await importHistory(db, input, true);
    await settleHistoryAnomalies(db, {
      from: DAY,
      goLive: GO_LIVE,
      batchId: input.batchId,
      actorUserId: null,
      now: new Date(),
    });

    // the runbook switches the DA off before the import and on again for their start date: an
    // active DA with no work day today IS reminded and reported, by design, history or not
    await migratorSql`update users set is_active = false where id = ${ba.id}`;

    const sent: string[] = [];
    const send: Sender = async (_target, payload) => {
      sent.push(payload.title);
    };
    // a morning when a reminder or a "belum mulai" alert would normally be due
    const [y, mo, d] = businessDateOf(new Date()).split('-').map(Number) as [
      number,
      number,
      number,
    ];
    for (const hour of [7, 8, 9, 17]) {
      await runNotificationJob(
        db,
        new Date(Date.UTC(y, mo - 1, d, hour - 7, hour === 7 ? 52 : 40)),
        send,
        {
          baIds: [ba.id],
        },
      );
    }
    // a switched off DA is not reminded and not reported; the history raised no alert and no low scorecard
    expect(sent).toEqual([]);
    const flagsNew = await db
      .select({ id: anomalyFlags.id })
      .from(anomalyFlags)
      .where(and(eq(anomalyFlags.baId, ba.id), eq(anomalyFlags.status, 'BARU')));
    expect(flagsNew).toHaveLength(0);
    // the jobs write their decisions to the log only when they decided something about this DA
    const logAfter = await countOf('notification_log');
    expect(logAfter - logBefore).toBeLessThanOrEqual(4);
  });
});

describe('the DA sales report as history (Revision 9, D168)', () => {
  it('writes one closed day per DA and date with one sale, leaves a day that exists alone, and runs once', async () => {
    const { input, ba, outlet, skuA } = await world();
    // the form history already holds this DA on DAY
    await importHistory(db, input, true);
    const map = (from: string, to: string) =>
      readNameMap(`nama_di_form,usulan_target,keyakinan,keputusan_anda\n${from},${to},HIGH,TERIMA`);
    const plan = planSalesReport(
      [
        ['NAME SALESMAN', 'OUTLET', 'DATE', 'NAME PRODUCT', 'QTY'],
        ['Nama Laporan', 'TOKO LAPORAN', new Date('2020-02-03T00:00:00Z'), 'PRODUK LAPORAN', 2],
        ['Nama Laporan', 'TOKO LAPORAN', new Date('2020-02-03T00:00:00Z'), 'PRODUK LAPORAN', 1],
        ['Nama Laporan', 'TOKO LAPORAN', new Date(`${DAY}T00:00:00Z`), 'PRODUK LAPORAN', 4],
      ],
      {
        bas: map('Nama Laporan', ba.username),
        outlets: map('TOKO LAPORAN', outlet.name),
        products: map('PRODUK LAPORAN', skuA),
      },
      { month: '2020-02' },
    );
    expect(plan.otherMonths).toBe(1);
    const report = { ...input, da: plan, spv: { visits: [], outcomes: [], emptyRows: 0 } };
    const first = await importHistory(db, { ...report, batchId: `${input.batchId}-sales` }, true);
    expect(first.created).toMatchObject({ shifts: 1, sales: 1, saleItems: 1, stockCounts: 0 });
    const [day] = await db
      .select()
      .from(shifts)
      .where(and(eq(shifts.baId, ba.id), eq(shifts.businessDate, '2020-02-03')));
    expect(day?.status).toBe('CLOSED');
    const sold = await db
      .select({ qty: saleItems.qty })
      .from(saleItems)
      .innerJoin(sales, eq(sales.id, saleItems.saleId))
      .where(eq(sales.shiftId, day?.id as string));
    expect(sold).toEqual([{ qty: 3 }]);

    // a day on DAY from the sales report meets the form history day: it is left alone
    const withDay = planSalesReport(
      [
        ['NAME SALESMAN', 'OUTLET', 'DATE', 'NAME PRODUCT', 'QTY'],
        ['Nama Laporan', 'TOKO LAPORAN', new Date(`${DAY}T00:00:00Z`), 'PRODUK LAPORAN', 4],
      ],
      {
        bas: map('Nama Laporan', ba.username),
        outlets: map('TOKO LAPORAN', outlet.name),
        products: map('PRODUK LAPORAN', skuA),
      },
      { month: DAY.slice(0, 7) },
    );
    const blocked = await importHistory(db, { ...report, da: withDay }, true);
    expect(blocked.created.shifts).toBe(0);
    expect(blocked.blocked).toHaveLength(1);

    const again = await importHistory(db, { ...report, batchId: `${input.batchId}-again` }, true);
    expect(again.created.shifts).toBe(0);
    expect(again.alreadyThere.shifts).toBe(1);
  });
});

// ---- sales of days after the launch that were never recorded in the app (D179) -----------------

/** Every row of the tables a late import must not change, as text, in a stable order. */
async function rowsOf(table: string): Promise<string[]> {
  const rows = await migratorSql.unsafe(`select t::text as row from ${table} t order by 1`);
  return rows.map((r) => r.row as string);
}
const KEPT = ['shifts', 'sales', 'sale_items', 'sale_customers', 'stock_counts', 'anomaly_flags'];
const snapshot = async () => {
  const all: Record<string, string[]> = {};
  for (const table of KEPT) all[table] = await rowsOf(table);
  return all;
};
const expectKept = async (before: Record<string, string[]>) => {
  const after = await snapshot();
  for (const table of KEPT) {
    const now = new Set(after[table]);
    expect(
      (before[table] ?? []).filter((row) => !now.has(row)),
      table,
    ).toEqual([]);
  }
};

/** A late entry input: one work day, one sale line, no stock count and nothing else. */
async function lateWorld() {
  const { input, ba, outlet, skuA } = await world();
  const shift = input.da.shifts[0] as DaShiftPlan;
  const late: HistoryImportInput = {
    ...input,
    lateEntry: true,
    goLive: '2020-01-01',
    spv: { visits: [], outcomes: [], emptyRows: 0 },
    da: {
      ...input.da,
      offDays: [],
      shifts: [{ ...shift, opening: [], closing: [], traffic: null, competitorTags: [] }],
    },
  };
  const [row] = await db.select({ id: products.id }).from(products).where(eq(products.name, skuA));
  return { input: late, ba, outlet, skuA, productId: row?.id as string };
}

async function openDay(baId: string, outletId: string) {
  const id = newId();
  await db.insert(shifts).values({
    id,
    baId,
    outletId,
    businessDate: DAY,
    openedAt: new Date(`${DAY}T02:00:00Z`),
    status: 'OPEN',
    clientUuid: newId(),
    isDummy: false,
    createdAt: new Date(`${DAY}T02:00:00Z`),
  });
  return id;
}

describe('late entry of unrecorded sales', () => {
  it('adds a new day with the late entry reason and changes nothing that exists', async () => {
    const { input, ba } = await lateWorld();
    const before = await snapshot();
    const done = await importHistory(db, input, true);
    expect(done.created).toMatchObject({ shifts: 1, sales: 1, saleItems: 1, stockCounts: 0 });
    expect(done.attached).toEqual([]);
    await expectKept(before);
    const audit = one(
      await migratorSql`
      select reason from audit_log where action = 'history.import'
      and request_id = ${`history:${input.batchId}`}`,
    );
    expect(audit.reason).toBe('Data penjualan yang belum tercatat di aplikasi');
    expect(await migratorSql`select 1 from sales where ba_id = ${ba.id}`).toHaveLength(1);
  });

  it('adds the sale to a day the DA opened without any sale, once, and leaves the day as it was', async () => {
    const { input, ba, outlet } = await lateWorld();
    const shiftId = await openDay(ba.id, outlet.id);
    const before = await snapshot();

    const check = await importHistory(db, input, false);
    expect(check.attached).toHaveLength(1);
    await expectKept(before);
    expect(await migratorSql`select 1 from sales where shift_id = ${shiftId}`).toHaveLength(0);

    const done = await importHistory(db, input, true);
    expect(done.attached).toMatchObject([{ units: 2, businessDate: DAY }]);
    expect(done.created).toMatchObject({ shifts: 0, sales: 1 });
    await expectKept(before);
    expect(await migratorSql`select 1 from sales where shift_id = ${shiftId}`).toHaveLength(1);

    const again = await importHistory(db, input, true);
    expect(again.created).toMatchObject({ shifts: 0, sales: 0 });
    expect(again.alreadyThere.shifts).toBe(1);
    expect(await migratorSql`select 1 from sales where shift_id = ${shiftId}`).toHaveLength(1);
  });

  it('leaves a day that already has sales alone and reports both amounts', async () => {
    const { input, ba, outlet, productId } = await lateWorld();
    const shiftId = await openDay(ba.id, outlet.id);
    const saleId = newId();
    await db.insert(sales).values({
      id: saleId,
      clientUuid: newId(),
      shiftId,
      baId: ba.id,
      outletId: outlet.id,
      businessDate: DAY,
      serverTime: new Date(`${DAY}T03:00:00Z`),
      occurredAt: new Date(`${DAY}T03:00:00Z`),
      createdBy: ba.id,
      isDummy: false,
    });
    await db.insert(saleItems).values({ id: newId(), saleId, productId, qty: 1 });
    const before = await snapshot();
    const done = await importHistory(db, input, true);
    expect(done.untouched).toMatchObject([{ appUnits: 1, fileUnits: 2 }]);
    expect(done.created).toMatchObject({ shifts: 0, sales: 0 });
    await expectKept(before);
    expect(await migratorSql`select 1 from sales where shift_id = ${shiftId}`).toHaveLength(1);
  });

  it('does not write when the DA worked at another store that day', async () => {
    const { input, ba } = await lateWorld();
    const region = await createRegion(db);
    const elsewhere = await createOutlet(db, region.id, {});
    await openDay(ba.id, elsewhere.id);
    const before = await snapshot();
    const done = await importHistory(db, input, true);
    expect(done.blocked).toHaveLength(1);
    expect(done.created).toMatchObject({ shifts: 0, sales: 0 });
    await expectKept(before);
  });

  it('refuses to write a sale to a demo account', async () => {
    const { input, ba } = await lateWorld();
    await migratorSql`update users set is_dummy = true where id = ${ba.id}`;
    const check = await importHistory(db, input, false);
    expect(check.problems).toEqual([`${ba.username} adalah akun demo`]);
    await expect(importHistory(db, input, true)).rejects.toThrow(/akun demo/);
    expect(await migratorSql`select 1 from shifts where ba_id = ${ba.id}`).toHaveLength(0);
    // the demo data tests of the same database refuse to run while any demo account exists
    await migratorSql`update users set is_dummy = false where id = ${ba.id}`;
  });

  it('stores the price of the file on the imported lines only, and a correction keeps it', async () => {
    const { input, ba, productId } = await lateWorld();
    await migratorSql`
      insert into product_prices (product_id, price_idr, valid_from)
      values (${productId}, 120000, '2019-01-01')`;
    // sales of a product can only be corrected while it is active
    await migratorSql`update products set is_active = true where id = ${productId}`;
    const shift = input.da.shifts[0] as DaShiftPlan;
    shift.sold = shift.sold.map((line) => ({ ...line, unitPriceIdr: 122000 }));

    const [value] = await plannedSaleValue(db, input.da.shifts);
    expect(value).toMatchObject({ valueIdr: 244000, unpriced: 0 });
    await importHistory(db, input, true);

    const stored = () => migratorSql`
      select i.unit_price_idr::int as price from sale_items i join sales s on s.id = i.sale_id
      where s.ba_id = ${ba.id} and s.voided_at is null`;
    expect(await stored()).toEqual([{ price: 122000 }]);

    const manager = await makeUser(db, { role: 'MANAGER' });
    const sale = one(await migratorSql`select id from sales where ba_id = ${ba.id}`);
    await correctSale(
      db,
      context(manager.id),
      actorOf(manager),
      sale.id,
      { items: [{ productId, qty: 1 }], reason: 'Jumlah salah' },
      new Date(),
    );
    expect(await stored()).toEqual([{ price: 122000 }]);
    // the list price itself is untouched
    expect(
      await migratorSql`select price_idr::int as price from product_prices where product_id = ${productId}`,
    ).toEqual([{ price: 120000 }]);
    await migratorSql`update products set is_active = false where id = ${productId}`;
  });

  it('values the plan at the list price of the business date', async () => {
    const { input, skuA } = await lateWorld();
    await migratorSql`
      insert into product_prices (product_id, price_idr, valid_from)
      select id, 120000, '2019-01-01' from products where name = ${skuA}`;
    const [value] = await plannedSaleValue(db, input.da.shifts);
    expect(value).toMatchObject({ valueIdr: 240000, unpriced: 0 });
  });
});
