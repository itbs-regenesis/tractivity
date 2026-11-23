/**
 * Demo data: 10 BAs, 1 SPV, 2 Managers, 10 regions with 2 to 3 generic outlets, KPIs with targets
 * and a realistic history (busier weekends, differences between BAs, days off, and a few
 * anomalies planted on purpose). Everything is marked is_dummy and `purge:dummy` removes exactly
 * that, never real data.
 *
 * The history is generated from a fixed random seed, so two runs give the same data.
 */
import { eq } from 'drizzle-orm';
import {
  addDays,
  type BusinessDate,
  businessDateOf,
  eachDay,
  isoWeekday,
  startOfBusinessDate,
} from '@/domain/dates';
import { hashPassword } from '../auth/passwords';
import { seal } from '../auth/secrets';
import type { Db } from '../db/client';
import { newId } from '../db/ids';
import {
  anomalyFlags,
  baRegions,
  nonWorkingDays,
  outlets,
  products,
  regions,
  saleCustomers,
  saleItems,
  sales,
  shifts,
  stockCounts,
  stockVisitItems,
  stockVisits,
  trafficReports,
  users,
} from '../db/schema';
import { recomputeRange } from '../services/anomalies';
import { createKpi, createTargets, patchTarget } from '../services/kpi';
import { seedProducts } from './base';

export const DUMMY_PASSWORD = 'Uriage-Contoh-2026';
/** The two factor seed of every demo Manager and SPV, so a developer can sign in. Never in production. */
export const DUMMY_TOTP_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

const FIRST = [
  'Siti',
  'Budi',
  'Ani',
  'Dewi',
  'Rina',
  'Agus',
  'Maya',
  'Putri',
  'Eko',
  'Lina',
  'Dian',
  'Yoga',
];
const LAST = [
  'Aminah',
  'Santoso',
  'Lestari',
  'Wijaya',
  'Pratama',
  'Sari',
  'Hidayat',
  'Kusuma',
  'Nugroho',
  'Rahma',
];

const PHONE_PREFIX = ['812', '813', '821', '852', '857', '878', '896'];

/** Small deterministic random generator (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)] as T,
    chance: (p: number) => next() < p,
  };
}

const WEEKDAY_FACTOR: Record<number, number> = {
  1: 0.8,
  2: 0.85,
  3: 0.9,
  4: 0.95,
  5: 1.25,
  6: 1.7,
  7: 1.5,
};

export type DummyOptions = {
  now?: Date;
  days?: number;
  /** Skip the slow password hashing (tests only). */
  fastPasswords?: boolean;
};

export type DummySummary = {
  users: number;
  regions: number;
  outlets: number;
  shifts: number;
  sales: number;
  anomalies: number;
};

type Ba = { id: string; username: string; regionId: string; outletIds: string[]; factor: number };

const at = (date: BusinessDate, hour: number, minute: number, second = 0): Date =>
  new Date(startOfBusinessDate(date).getTime() + ((hour * 60 + minute) * 60 + second) * 1000);

async function insertChunks<T>(
  rows: T[],
  insert: (chunk: T[]) => Promise<unknown>,
  size = 500,
): Promise<void> {
  for (let i = 0; i < rows.length; i += size) await insert(rows.slice(i, i + size));
}

export async function seedDummy(db: Db, options: DummyOptions = {}): Promise<DummySummary> {
  const now = options.now ?? new Date();
  const days = options.days ?? 90;
  const today = businessDateOf(now);
  const random = rng(20261026);

  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.isDummy, true))
    .limit(1);
  if (existing) throw new Error('Data contoh sudah ada. Jalankan purge:dummy dulu.');

  let catalogue = await db.select().from(products).where(eq(products.isActive, true));
  if (catalogue.length === 0) {
    await seedProducts(db);
    catalogue = await db.select().from(products).where(eq(products.isActive, true));
  }
  // a few products sell much more than the rest
  const weights = catalogue.map((_, i) => 1 / (1 + (i % 11)));
  const weighted = () => {
    const total = weights.reduce((a, b) => a + b, 0);
    let r = random.next() * total;
    for (const [i, w] of weights.entries()) {
      r -= w;
      if (r <= 0) return catalogue[i] as (typeof catalogue)[number];
    }
    return catalogue[0] as (typeof catalogue)[number];
  };

  // ---- people, regions, outlets ------------------------------------------------------------
  const hash = options.fastPasswords ? 'x' : await hashPassword(DUMMY_PASSWORD);
  const sealedTotp = seal(DUMMY_TOTP_SECRET);
  const person = (i: number) => `${FIRST[i % FIRST.length]} ${LAST[(i * 3) % LAST.length]}`;
  const staff = [
    { username: 'manager1', fullName: 'Rina Wijaya (Contoh)', role: 'MANAGER' },
    { username: 'manager2', fullName: 'Agus Pratama (Contoh)', role: 'MANAGER' },
    { username: 'spv1', fullName: 'Dewi Lestari (Contoh)', role: 'SPV' },
  ];
  const staffRows = staff.map((s) => ({
    id: newId(),
    username: s.username,
    fullName: s.fullName,
    role: s.role,
    passwordHash: hash,
    mustChangePassword: false,
    totpSecretEnc: sealedTotp,
    totpEnabledAt: now,
    isDummy: true,
  }));
  await db.insert(users).values(staffRows);
  const manager = staffRows[0] as (typeof staffRows)[number];

  const regionRows = Array.from({ length: 10 }, (_, i) => ({
    id: newId(),
    name: `Wilayah ${String.fromCharCode(65 + i)} (Contoh)`,
    isDummy: true,
  }));
  await db.insert(regions).values(regionRows);
  const outletRows = regionRows.flatMap((r, i) =>
    Array.from({ length: 2 + (i % 2) }, (_, k) => ({
      id: newId(),
      regionId: r.id,
      name: `Outlet Contoh ${String.fromCharCode(65 + i)}${k + 1}`,
      guardianName: `GUARD CONTOH ${String.fromCharCode(65 + i)}${k + 1}`,
      city: ['Jakarta', 'Bandung', 'Surabaya', 'Medan', 'Semarang'][i % 5] as string,
      opensAt: k === 0 ? '10:00' : null,
      closesAt: k === 0 ? '22:00' : null,
      isDummy: true,
    })),
  );
  await db.insert(outlets).values(outletRows);

  const factors = [1.0, 0.8, 1.2, 0.7, 1.1, 0.9, 3.2, 1.0, 0.6, 1.3]; // BA 7 sells far above the rest
  const baRows = Array.from({ length: 10 }, (_, i) => ({
    id: newId(),
    username: `ba${String(i + 1).padStart(2, '0')}`,
    fullName: `${person(i)} (Contoh)`,
    role: 'BA',
    passwordHash: hash,
    mustChangePassword: false,
    isDummy: true,
  }));
  await db.insert(users).values(baRows);
  await db
    .insert(baRegions)
    .values(baRows.map((b, i) => ({ baId: b.id, regionId: (regionRows[i] as { id: string }).id })));
  const bas: Ba[] = baRows.map((b, i) => ({
    id: b.id,
    username: b.username,
    regionId: (regionRows[i] as { id: string }).id,
    outletIds: outletRows
      .filter((o) => o.regionId === (regionRows[i] as { id: string }).id)
      .map((o) => o.id),
    factor: factors[i] as number,
  }));

  // ---- days off ------------------------------------------------------------------------------
  const allDays = eachDay(addDays(today, -days), addDays(today, -1));
  const offByBa = new Map<string, Set<string>>();
  const off = (baId: string, date: string) => offByBa.get(baId)?.has(date) ?? false;
  const markOff = (
    baId: string,
    dates: string[],
    reason: string,
    rows: Array<typeof nonWorkingDays.$inferInsert>,
  ) => {
    for (const d of dates) {
      if (!offByBa.has(baId)) offByBa.set(baId, new Set());
      offByBa.get(baId)?.add(d);
      rows.push({
        id: newId(),
        baId,
        businessDate: d,
        reason,
        createdBy: manager.id,
        isDummy: true,
      });
    }
  };
  const offRows: Array<typeof nonWorkingDays.$inferInsert> = [];
  const holiday = allDays[Math.floor(allDays.length * 0.55)] as BusinessDate;
  for (const ba of bas) markOff(ba.id, [holiday], 'Libur nasional (contoh)', offRows);
  markOff(
    (bas[1] as Ba).id,
    eachDay(addDays(today, -40), addDays(today, -36)),
    'Cuti tahunan (contoh)',
    offRows,
  );
  markOff(
    (bas[8] as Ba).id,
    eachDay(addDays(today, -22), addDays(today, -20)),
    'Cuti sakit (contoh)',
    offRows,
  );
  await insertChunks(offRows, (chunk) => db.insert(nonWorkingDays).values(chunk));

  // ---- history ---------------------------------------------------------------------------------
  type Plant = Partial<{
    addStock: boolean;
    inflate: boolean;
    burst: boolean;
    offHours: boolean;
    lateSync: boolean;
    unclosed: boolean;
  }>;
  const plants = new Map<string, Plant>();
  const plant = (baIndex: number, daysAgo: number, p: Plant) =>
    plants.set(`${(bas[baIndex] as Ba).id}|${addDays(today, -daysAgo)}`, p);
  plant(2, 10, { addStock: true });
  for (const d of [20, 19, 18]) plant(4, d, { inflate: true });
  plant(1, 7, { burst: true });
  plant(7, 5, { offHours: true });
  plant(3, 4, { lateSync: true });
  plant(5, 3, { unclosed: true });

  const lastClosing = new Map<string, Map<string, number>>(); // outlet -> product -> qty
  const shiftRows: Array<typeof shifts.$inferInsert> = [];
  const countRows: Array<typeof stockCounts.$inferInsert> = [];
  const saleRows: Array<typeof sales.$inferInsert> = [];
  const itemRows: Array<typeof saleItems.$inferInsert> = [];
  // Field data (customers, Data Traffic, stock visits) has its own random stream, so adding it
  // never changes the sales history that the planted anomalies and the tests depend on.
  const field = rng(20261106);
  const customerRows: Array<typeof saleCustomers.$inferInsert> = [];
  const trafficRows: Array<typeof trafficReports.$inferInsert> = [];
  const customerSince = addDays(today, -60);

  for (const date of [...allDays]) {
    const weekday = isoWeekday(date);
    for (const ba of bas) {
      if (off(ba.id, date)) continue;
      const planted = plants.get(`${ba.id}|${date}`) ?? {};
      const forced = Object.keys(planted).length > 0; // a planted anomaly needs its day to be worked
      if (!forced && !random.chance(weekday >= 6 ? 0.96 : 0.82)) continue; // not every normal day is worked

      const outletId = random.chance(0.75)
        ? (ba.outletIds[0] as string)
        : random.pick(ba.outletIds);
      const closing = lastClosing.get(outletId) ?? new Map<string, number>();
      const opening = new Map<string, number>();
      for (const p of catalogue) {
        const left = closing.get(p.id);
        opening.set(p.id, left === undefined || left < 3 ? 6 : left); // refilled when it runs low
      }

      const shiftId = newId();
      const openedAt = at(date, 9, random.int(30, 59));
      const isUnclosed = planted.unclosed === true;
      shiftRows.push({
        id: shiftId,
        baId: ba.id,
        outletId,
        businessDate: date,
        openedAt,
        status: isUnclosed ? 'OPEN' : 'CLOSED',
        closedAt: isUnclosed ? null : at(date, 21, random.int(0, 20)),
        isDummy: true,
      });
      for (const [productId, qty] of opening)
        countRows.push({ shiftId, kind: 'BUKA', productId, qty });

      const sold = new Map<string, number>();
      const transactions = Math.max(
        1,
        Math.round(5.5 * ba.factor * (WEEKDAY_FACTOR[weekday] ?? 1) + random.int(-2, 2)),
      );
      const times: Date[] = [];
      for (let t = 0; t < transactions; t++) {
        // afternoons and evenings are busier
        const hour = random.chance(0.6) ? random.int(14, 20) : random.int(10, 21);
        times.push(at(date, hour, random.int(0, 59), random.int(0, 59)));
      }
      if (planted.burst) {
        const base = at(date, 15, 20);
        // eight in a minute: a few may find an empty shelf and be skipped, five are still a burst
        for (let i = 0; i < 8; i++) times.push(new Date(base.getTime() + i * 7000));
      }
      if (planted.offHours) times.push(at(date, 6, 40), at(date, 23, 15));
      times.sort((a, b) => a.getTime() - b.getTime());

      let made = 0;
      // the planted late sync lands on the second sale, or on the only one of a quiet day (a day with
      // a single sale used to lose it, and the check on the demo data then failed on some dates)
      const lateIndex = Math.min(1, times.length - 1);
      for (const occurredAt of times) {
        const items = new Map<string, number>();
        const lines = random.chance(0.55) ? 1 : random.chance(0.7) ? 2 : 3;
        for (let l = 0; l < lines; l++) {
          const p = weighted();
          const available =
            (opening.get(p.id) ?? 0) - (sold.get(p.id) ?? 0) - (items.get(p.id) ?? 0);
          if (available <= 0) continue;
          items.set(p.id, (items.get(p.id) ?? 0) + Math.min(available, random.chance(0.8) ? 1 : 2));
        }
        if (items.size === 0) continue;

        const late = planted.lateSync === true && made === lateIndex;
        // the planted late sale is never a voided one (a voided sale raises no flag)
        // a planted day keeps all its sales: a voided sale would hide the anomaly planted on it
        const voided = random.chance(0.03) && !late && !forced;
        made += 1;
        const saleId = newId();
        saleRows.push({
          id: saleId,
          clientUuid: crypto.randomUUID(),
          shiftId,
          baId: ba.id,
          outletId,
          businessDate: date,
          serverTime: late ? new Date(occurredAt.getTime() + 2 * 3_600_000) : occurredAt,
          clientTime: late ? occurredAt : null,
          occurredAt,
          createdBy: ba.id,
          isDummy: true,
          ...(voided && {
            voidedAt: new Date(occurredAt.getTime() + 120_000),
            voidReason: 'Salah input produk (contoh)',
            voidedBy: ba.id,
          }),
        });
        for (const [productId, qty] of items) {
          itemRows.push({ id: newId(), saleId, productId, qty });
          if (!voided) sold.set(productId, (sold.get(productId) ?? 0) + qty);
        }
        // the customer step exists for the last two months: most give a name and number, some skip
        if (date >= customerSince) {
          const roll = field.next();
          const recordedAt = late ? new Date(occurredAt.getTime() + 2 * 3_600_000) : occurredAt;
          if (roll < 0.62) {
            customerRows.push({
              saleId,
              declined: false,
              name: `${field.pick(FIRST)} ${field.pick(LAST)}`,
              phone: `+62${field.pick(PHONE_PREFIX)}${field.int(1_000_000, 9_999_999)}`,
              recordedAt,
            });
          } else if (roll < 0.9) {
            customerRows.push({ saleId, declined: true, recordedAt });
          }
        }
      }

      // Data Traffic: most days are filled in, in two saves (around two o'clock and at closing)
      if (date >= customerSince && field.chance(0.9)) {
        const visitors = made * field.int(6, 10) + field.int(3, 12);
        const approached = Math.min(visitors, Math.round(visitors * (0.45 + field.next() * 0.25)));
        const browsing = Math.min(visitors, Math.round(visitors * (0.15 + field.next() * 0.15)));
        const storeTx = field.chance(0.7) ? Math.max(0, made + field.int(-1, 2)) : null;
        const saves = [
          { hour: 14, minute: field.int(0, 40), share: 0.55, final: false },
          { hour: 20, minute: field.int(15, 50), share: 1, final: true },
        ];
        for (const [index, save] of saves.entries()) {
          const capturedAt = at(date, save.hour, save.minute);
          trafficRows.push({
            id: newId(),
            clientUuid: crypto.randomUUID(),
            shiftId,
            revision: index + 1,
            baId: ba.id,
            outletId,
            businessDate: date,
            visitors: Math.round(visitors * save.share),
            approached: Math.round(approached * save.share),
            browsing: Math.round(browsing * save.share),
            storeUriageTransactions: save.final ? storeTx : null,
            note: save.final && field.chance(0.08) ? 'Ada promo besar di toko (contoh)' : null,
            capturedAt,
            recordedAt: new Date(capturedAt.getTime() + field.int(2, 40) * 1000),
            recordedBy: ba.id,
            late: false,
            isDummy: true,
          });
        }
      }

      if (!isUnclosed) {
        const closingNow = new Map<string, number>();
        for (const p of catalogue) {
          let left = (opening.get(p.id) ?? 0) - (sold.get(p.id) ?? 0);
          if (planted.addStock && catalogue.indexOf(p) < 3) left += 6; // stock was added during the day
          if (planted.inflate && (sold.get(p.id) ?? 0) > 0) left = opening.get(p.id) ?? left; // claims without stock moving
          closingNow.set(p.id, Math.max(0, left));
          countRows.push({ shiftId, kind: 'TUTUP', productId: p.id, qty: Math.max(0, left) });
        }
        lastClosing.set(outletId, closingNow);
      } else {
        const after = new Map<string, number>();
        for (const p of catalogue)
          after.set(p.id, Math.max(0, (opening.get(p.id) ?? 0) - (sold.get(p.id) ?? 0)));
        lastClosing.set(outletId, after);
      }
    }
  }

  await insertChunks(shiftRows, (chunk) => db.insert(shifts).values(chunk));
  await insertChunks(countRows, (chunk) => db.insert(stockCounts).values(chunk), 1000);
  await insertChunks(saleRows, (chunk) => db.insert(sales).values(chunk));
  await insertChunks(itemRows, (chunk) => db.insert(saleItems).values(chunk), 1000);
  await insertChunks(customerRows, (chunk) => db.insert(saleCustomers).values(chunk));
  await insertChunks(trafficRows, (chunk) => db.insert(trafficReports).values(chunk));

  // ---- stock visits of the supervisor: a few shops a day for the last two weeks -------------------
  const spv = staffRows[2] as (typeof staffRows)[number];
  const visitRows: Array<typeof stockVisits.$inferInsert> = [];
  const visitItemRows: Array<typeof stockVisitItems.$inferInsert> = [];
  const LOW_LEVEL = 3;
  for (let back = 13; back >= 1; back--) {
    const date = addDays(today, -back);
    for (let n = 0; n < 2 + (back % 2); n++) {
      const outlet = field.pick(outletRows);
      const lowShop = field.chance(0.3);
      const lines = catalogue.map((p) => ({
        productId: p.id,
        qty: lowShop && field.chance(0.3) ? field.int(0, LOW_LEVEL) : field.int(LOW_LEVEL + 1, 14),
      }));
      const lowCount = lines.filter((l) => l.qty <= LOW_LEVEL).length;
      const capturedAt = at(date, field.int(11, 17), field.int(0, 59));
      const visitId = newId();
      visitRows.push({
        id: visitId,
        clientUuid: crypto.randomUUID(),
        outletId: outlet.id,
        businessDate: date,
        visitedBy: spv.id,
        restockAdvised: lowCount >= 4,
        note: lowCount >= 4 ? 'Banyak produk tinggal sedikit (contoh)' : null,
        itemCount: lines.length,
        lowCount,
        lowLevel: LOW_LEVEL,
        capturedAt,
        recordedAt: new Date(capturedAt.getTime() + field.int(5, 60) * 1000),
        late: false,
        isDummy: true,
      });
      for (const l of lines) visitItemRows.push({ visitId, productId: l.productId, qty: l.qty });
    }
  }
  await insertChunks(visitRows, (chunk) => db.insert(stockVisits).values(chunk));
  await insertChunks(visitItemRows, (chunk) => db.insert(stockVisitItems).values(chunk), 1000);

  // ---- KPIs and targets, including a version change in the past ---------------------------------
  const ctx = { requestId: 'seed', ip: null, actorUserId: manager.id };
  const longAgo = at(addDays(today, -days), 9, 0);
  const monthly = await createKpi(
    db,
    ctx,
    {
      name: 'Unit terjual bulanan',
      metric: 'unit_terjual',
      period: 'MONTHLY',
      validFrom: addDays(today, -days),
    },
    longAgo,
    { isDummy: true },
  );
  const daily = await createKpi(
    db,
    ctx,
    {
      name: 'Transaksi harian',
      metric: 'jumlah_transaksi',
      period: 'DAILY',
      validFrom: addDays(today, -days),
    },
    longAgo,
    { isDummy: true },
  );
  const weekly = await createKpi(
    db,
    ctx,
    {
      name: 'Unit per transaksi mingguan',
      metric: 'unit_per_transaksi',
      period: 'WEEKLY',
      validFrom: addDays(today, -days),
    },
    longAgo,
    { isDummy: true },
  );
  const active = await createKpi(
    db,
    ctx,
    {
      name: 'Hari aktif bulanan',
      metric: 'hari_aktif',
      period: 'MONTHLY',
      validFrom: addDays(today, -days),
    },
    longAgo,
    { isDummy: true },
  );
  const sun = await createKpi(
    db,
    ctx,
    {
      name: 'BARIESUN mingguan',
      metric: 'unit_terjual_per_sku',
      period: 'WEEKLY',
      productRange: 'BARIESUN',
      validFrom: addDays(today, -days),
    },
    longAgo,
    { isDummy: true },
  );
  const common = {
    weight: 1,
    capPct: 100,
    proportional: false,
    baIds: [] as string[],
    outletIds: [] as string[],
  };
  const first = await createTargets(
    db,
    ctx,
    { ...common, seriesId: monthly.seriesId, scope: 'ALL', value: 140, weight: 3 },
    longAgo,
    { isDummy: true },
  );
  await createTargets(
    db,
    ctx,
    { ...common, seriesId: daily.seriesId, scope: 'ALL', value: 6 },
    longAgo,
    { isDummy: true },
  );
  await createTargets(
    db,
    ctx,
    { ...common, seriesId: weekly.seriesId, scope: 'ALL', value: 1.8 },
    longAgo,
    { isDummy: true },
  );
  await createTargets(
    db,
    ctx,
    {
      ...common,
      seriesId: active.seriesId,
      scope: 'ALL',
      value: 20,
      proportional: true,
      weight: 2,
    },
    longAgo,
    { isDummy: true },
  );
  await createTargets(
    db,
    ctx,
    { ...common, seriesId: sun.seriesId, scope: 'ALL', value: 8 },
    longAgo,
    { isDummy: true },
  );
  // one BA has their own, higher monthly target
  await createTargets(
    db,
    ctx,
    {
      ...common,
      seriesId: monthly.seriesId,
      scope: 'BA',
      baIds: [(bas[6] as Ba).id],
      value: 300,
      weight: 3,
    },
    longAgo,
    { isDummy: true },
  );
  // the shared monthly target was raised 30 days ago (or halfway into a shorter history): older
  // months keep the old figure
  const raiseAt = at(addDays(today, -Math.min(30, Math.floor(days / 2))), 9, 0);
  const target = first.created[0];
  if (target && days >= 2) await patchTarget(db, ctx, target.id, { value: 160 }, raiseAt);

  // ---- anomaly flags for the history -------------------------------------------------------------
  await recomputeRange(db, addDays(today, -days), today, now);
  const flagCount = await db
    .select({ id: anomalyFlags.id })
    .from(anomalyFlags)
    .where(eq(anomalyFlags.isDummy, true));

  return {
    users: staffRows.length + baRows.length,
    regions: regionRows.length,
    outlets: outletRows.length,
    shifts: shiftRows.length,
    sales: saleRows.length,
    anomalies: flagCount.length,
  };
}
