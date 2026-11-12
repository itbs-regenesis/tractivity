import { createHash } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';
import { and, asc, eq } from 'drizzle-orm';
import { addDays, businessDateOf, startOfBusinessDate } from '@/domain/dates';
import type { ScorecardAnswers } from '@/domain/scorecard';
import type { Db } from '../db/client';
import { outlets, products, regions, shifts, users } from '../db/schema';
import { createStockVisit, saveTraffic } from '../services/field';
import { createMovement } from '../services/ops';
import { createSale } from '../services/sales';
import { createScorecard } from '../services/scorecards';
import { closeShift, openShift } from '../services/shifts';

/*
 * A handful of demo records for the pilot and the QA round (D134): six work days of the BA Admin in
 * the three test stores, with sales, Data Traffic (with the two new notes), stock counts, two stock
 * visits of the SPV Admin and three scorecards. The stores are shaped on purpose so every new page
 * has something to show: store A runs out, store B has plenty and sells slowly, store C is in
 * between (so "Stok realtime" can suggest moving stock from B to A).
 * Everything goes through the same services the app uses, with past timestamps, and is flagged as
 * demo data because the test accounts and stores are (`pnpm purge:dummy` removes all of it).
 */

const HOUR = 3_600_000;

/** A repeatable UUID from a text, so running the seeder twice cannot make two of anything. */
function uuidFrom(text: string): string {
  const hex = createHash('sha1').update(`tractivity-qa:${text}`).digest('hex');
  const variant = ((Number.parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80)
    .toString(16)
    .padStart(2, '0');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(18, 20)}-${hex.slice(20, 32)}`;
}

/** A small valid PNG of one colour: the stand-in for a photo of a shelf. */
function solidPng(width: number, height: number, [r, g, b]: [number, number, number]): Uint8Array {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // colour type: RGB
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) {
    row[1 + x * 3] = r;
    row[2 + x * 3] = g;
    row[3 + x * 3] = b;
  }
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

type Profile = {
  /** Units on the shelf at the start of the first visit, by position in the product list. */
  stock: (index: number) => number;
  sales: number;
  visitors: number;
  stockOutNote?: string;
  competitorActivity?: string;
  competitorTags?: string[];
};

const PROFILES: Record<string, Profile> = {
  'Uji Sistem Toko A': {
    stock: (i) => (i % 5 === 0 ? 9 : i % 3 === 0 ? 1 : 0),
    sales: 4,
    visitors: 140,
    stockOutNote: 'Cica Daily dan Thermal Water kosong sejak 3 hari, menunggu kiriman Guardian.',
    competitorActivity: 'Bioderma: promo beli 2 gratis 1 di end gondola.',
    competitorTags: ['BIODERMA:PROMO', 'BIODERMA:DISPLAY', 'LRP:GWP'],
  },
  'Uji Sistem Toko B': {
    stock: (i) => 28 + ((i * 7) % 18),
    sales: 2,
    visitors: 55,
    competitorActivity: 'LRP: gimmick tester gratis di meja depan.',
    competitorTags: ['LRP:GWP'],
  },
  'Uji Sistem Toko C': {
    stock: (i) => 5 + ((i * 3) % 11),
    sales: 3,
    visitors: 90,
  },
};

export type QaSummary = {
  skipped: boolean;
  reason?: string;
  shifts: number;
  sales: number;
  trafficReports: number;
  stockVisits: number;
  movements: number;
  scorecards: number;
};

export async function seedQa(db: Db, now: Date = new Date()): Promise<QaSummary> {
  const empty: QaSummary = {
    skipped: true,
    shifts: 0,
    sales: 0,
    trafficReports: 0,
    stockVisits: 0,
    movements: 0,
    scorecards: 0,
  };

  const [ba] = await db.select().from(users).where(eq(users.username, 'ba.admin'));
  const [spv] = await db.select().from(users).where(eq(users.username, 'spv.admin'));
  if (!ba || !spv) {
    return { ...empty, reason: 'the test accounts are missing: run pnpm pilot:update first' };
  }
  const [region] = await db.select().from(regions).where(eq(regions.name, 'UJI SISTEM'));
  if (!region) return { ...empty, reason: 'the test region UJI SISTEM is missing' };
  const stores = await db
    .select()
    .from(outlets)
    .where(and(eq(outlets.regionId, region.id), eq(outlets.isActive, true)))
    .orderBy(asc(outlets.name));
  if (stores.length < 3) return { ...empty, reason: 'the three test stores are missing' };
  const [already] = await db.select({ id: shifts.id }).from(shifts).where(eq(shifts.baId, ba.id));
  if (already) return { ...empty, reason: 'BA Admin already has work days: nothing added' };
  const catalogue = await db
    .select({ id: products.id, name: products.name })
    .from(products)
    .where(eq(products.isActive, true))
    .orderBy(asc(products.sortOrder), asc(products.name));
  if (catalogue.length === 0)
    return { ...empty, reason: 'there are no products: run pnpm db:seed' };

  const context = { requestId: 'seed-qa', ip: null, actorUserId: null };
  const baActor = { id: ba.id, role: 'BA' as const };
  const spvActor = { id: spv.id, role: 'SPV' as const };
  const today = businessDateOf(now);
  const summary: QaSummary = {
    skipped: false,
    shifts: 0,
    sales: 0,
    trafficReports: 0,
    stockVisits: 0,
    movements: 0,
    scorecards: 0,
  };

  // what each store holds at the end of its last visit
  const shelf = new Map<string, number[]>();
  const shiftsOfDay: Array<'PAGI' | 'MIDDLE' | 'SIANG'> = ['PAGI', 'MIDDLE', 'SIANG'];

  // six work days, oldest first: C, B, A, C, B, A
  for (let k = 6; k >= 1; k--) {
    const date = addDays(today, -k);
    const store = stores[(6 - k + 2) % 3];
    if (!store) continue;
    const profile = PROFILES[store.name] ?? PROFILES['Uji Sistem Toko C'];
    if (!profile) continue;
    const day = startOfBusinessDate(date).getTime();
    const opening = shelf.get(store.id) ?? catalogue.map((_, i) => profile.stock(i));
    const workShift = shiftsOfDay[k % 3] ?? 'PAGI';

    const opened = await openShift(
      db,
      context,
      baActor,
      {
        clientUuid: uuidFrom(`open:${date}`),
        outletId: store.id,
        workShift,
        counts: catalogue.map((p, i) => ({ productId: p.id, qty: opening[i] ?? 0 })),
      },
      new Date(day + 9 * HOUR),
    );
    summary.shifts += 1;

    const closing = [...opening];
    for (let n = 0; n < profile.sales; n++) {
      // a product that still has stock, moving along the list from day to day
      let pick = (k * 5 + n * 7) % catalogue.length;
      for (let step = 0; step < catalogue.length && (closing[pick] ?? 0) <= 0; step++) {
        pick = (pick + 1) % catalogue.length;
      }
      const product = catalogue[pick];
      if (!product || (closing[pick] ?? 0) <= 0) continue;
      const qty = Math.min(closing[pick] ?? 0, 1 + ((k + n) % 3));
      closing[pick] = (closing[pick] ?? 0) - qty;
      await createSale(
        db,
        context,
        baActor,
        {
          clientUuid: uuidFrom(`sale:${date}:${n}`),
          customer: { declined: true },
          items: [{ productId: product.id, qty }],
        },
        new Date(day + (11 + n * 2) * HOUR),
      );
      summary.sales += 1;
    }

    await saveTraffic(
      db,
      context,
      baActor,
      {
        clientUuid: uuidFrom(`traffic:${date}`),
        visitors: profile.visitors + k,
        approached: Math.round(profile.visitors * 0.45),
        browsing: Math.round(profile.visitors * 0.2),
        storeUriageTransactions: profile.sales + 1,
        note: 'Data uji untuk QA.',
        ...(profile.stockOutNote ? { stockOutNote: profile.stockOutNote } : {}),
        ...(profile.competitorActivity ? { competitorActivity: profile.competitorActivity } : {}),
        ...(profile.competitorTags ? { competitorTags: profile.competitorTags } : {}),
      },
      new Date(day + 15 * HOUR),
    );
    summary.trafficReports += 1;

    await closeShift(
      db,
      context,
      baActor,
      {
        shiftId: opened.id,
        counts: catalogue.map((p, i) => ({ productId: p.id, qty: closing[i] ?? 0 })),
      },
      new Date(day + 19 * HOUR),
    );
    shelf.set(store.id, closing);
  }

  // two visits of the SPV: store B (plenty) and store A (running out, restock advised)
  const visits: Array<{ name: string; daysAgo: number; advise: boolean; note: string }> = [
    {
      name: 'Uji Sistem Toko B',
      daysAgo: 2,
      advise: false,
      note: 'Stok banyak, perputaran lambat.',
    },
    {
      name: 'Uji Sistem Toko A',
      daysAgo: 1,
      advise: true,
      note: 'Banyak produk habis, mohon restock.',
    },
  ];
  for (const visit of visits) {
    const store = stores.find((s) => s.name === visit.name);
    if (!store) continue;
    const held = shelf.get(store.id) ?? [];
    await createStockVisit(
      db,
      context,
      spvActor,
      {
        clientUuid: uuidFrom(`visit:${visit.name}`),
        outletId: store.id,
        restockAdvised: visit.advise,
        note: visit.note,
        items: catalogue.slice(0, 12).map((p, i) => ({ productId: p.id, qty: held[i] ?? 0 })),
      },
      new Date(startOfBusinessDate(addDays(today, -visit.daysAgo)).getTime() + 14 * HOUR),
    );
    summary.stockVisits += 1;
  }

  // a delivery into store A, and a transfer from the well stocked store B to A, both after the counts
  const storeA = stores.find((s) => s.name === 'Uji Sistem Toko A');
  const storeB = stores.find((s) => s.name === 'Uji Sistem Toko B');
  const moveAt = new Date(startOfBusinessDate(today).getTime() + 1 * HOUR);
  if (storeA && storeB && catalogue.length >= 3) {
    const [p0, p1, p2] = catalogue as [
      (typeof catalogue)[number],
      (typeof catalogue)[number],
      (typeof catalogue)[number],
    ];
    await createMovement(
      db,
      context,
      spvActor,
      {
        clientUuid: uuidFrom('movement:delivery'),
        kind: 'DELIVERY',
        toOutletId: storeA.id,
        note: 'Kiriman Guardian (data contoh)',
        items: [
          { productId: p0.id, qty: 12 },
          { productId: p1.id, qty: 6 },
        ],
      },
      moveAt,
    );
    await createMovement(
      db,
      context,
      spvActor,
      {
        clientUuid: uuidFrom('movement:transfer'),
        kind: 'TRANSFER',
        fromOutletId: storeB.id,
        toOutletId: storeA.id,
        note: 'Pindah dari toko berlebih (data contoh)',
        items: [{ productId: p2.id, qty: 8 }],
      },
      moveAt,
    );
    summary.movements += 2;
  }

  // three scorecards, one per store, with a stand-in photo of the shelf
  const cards: Array<{
    name: string;
    yes: number;
    colour: [number, number, number];
    weekday: number;
  }> = [
    { name: 'Uji Sistem Toko A', yes: 3, colour: [200, 110, 90], weekday: 140 },
    { name: 'Uji Sistem Toko B', yes: 6, colour: [90, 160, 130], weekday: 60 },
    { name: 'Uji Sistem Toko C', yes: 5, colour: [110, 140, 200], weekday: 95 },
  ];
  const yesNoKeys = [
    'planogram_sesuai',
    'header_logo',
    'hero_eye_level',
    'price_tag',
    'tester_tersedia',
    'stok_lengkap',
  ];
  for (const card of cards) {
    const store = stores.find((s) => s.name === card.name);
    if (!store) continue;
    const answers: ScorecardAnswers = {};
    yesNoKeys.forEach((key, index) => {
      answers[key] = index < card.yes ? 'YA' : 'TIDAK';
    });
    answers.catatan_planogram = 'Data uji untuk QA.';
    answers.ada_promosi = card.yes >= 5 ? 'YA' : 'TIDAK';
    answers.traffic_weekday = card.weekday;
    answers.traffic_weekend = Math.round(card.weekday * 1.6);
    answers.sales_kompetitor = {
      LRP: '15-25 jt',
      BIODERMA: '25-40 jt',
      CETAPHIL: '10-15 jt',
      LABORE: '<10 jt',
      ERHA: '15-25 jt',
    };
    await createScorecard(
      db,
      context,
      spvActor,
      { clientUuid: uuidFrom(`card:${card.name}`), outletId: store.id, answers },
      [
        {
          fieldKey: 'foto_planogram',
          fileName: 'rak-uji.png',
          bytes: solidPng(160, 120, card.colour),
        },
      ],
      new Date(startOfBusinessDate(addDays(today, -1)).getTime() + 16 * HOUR),
    );
    summary.scorecards += 1;
  }

  return summary;
}
