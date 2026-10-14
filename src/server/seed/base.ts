import { readFileSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import type { RequestContext } from '../audit/audit';
import { hashPassword } from '../auth/passwords';
import type { Db } from '../db/client';
import { appSettings, outlets, users } from '../db/schema';
import { createOutlet } from '../services/outlets';
import { importProducts } from '../services/product-import';
import { createUser } from '../services/users';
import { seedPromotions } from './promotions';
import { seedTargets } from './targets';

/** Known development password for every demo account. Never used outside demo data. */
export const DEMO_PASSWORD = 'Uriage-Demo-2026';

export const DEMO_SPV = [
  { username: 'spv1', fullName: 'Supervisor Satu (Demo)' },
  { username: 'spv2', fullName: 'Supervisor Dua (Demo)' },
] as const;

export const DEMO_BA = [
  ['ba01', 'Ayu Lestari (Demo)'],
  ['ba02', 'Budi Santoso (Demo)'],
  ['ba03', 'Citra Dewi (Demo)'],
  ['ba04', 'Dedi Pratama (Demo)'],
  ['ba05', 'Eka Wulandari (Demo)'],
  ['ba06', 'Fajar Nugroho (Demo)'],
  ['ba07', 'Gita Permata (Demo)'],
  ['ba08', 'Hendra Kusuma (Demo)'],
  ['ba09', 'Intan Maharani (Demo)'],
  ['ba10', 'Joko Susilo (Demo)'],
] as const;

export const DEMO_OUTLETS = [
  { code: 'GRD-PIK', name: 'Guardian Mal Pantai Indah', city: 'Jakarta' },
  { code: 'GRD-PVJ', name: 'Guardian Mal Paris Hills', city: 'Bandung' },
  { code: 'GRD-TNJ', name: 'Guardian Plaza Tunjungan Raya', city: 'Surabaya' },
  { code: 'GRD-BSD', name: 'Guardian Pusat Belanja BSD', city: 'Tangerang' },
  { code: 'GRD-SBK', name: 'Guardian Mal Summer Bekasi', city: 'Bekasi' },
  { code: 'GRD-MGC', name: 'Guardian Mal Margo Kota', city: 'Depok' },
  { code: 'GRD-PRG', name: 'Guardian Mal Paragon Kota', city: 'Semarang' },
  { code: 'GRD-SNP', name: 'Guardian Mal Sun Medan', city: 'Medan' },
] as const;

export type SeedSummary = {
  users: number;
  outlets: number;
  products: number;
  demoPassword: string;
};

/**
 * Loads the demo base data (users, outlets, products, settings) through the application's own
 * services. Safe to run again: existing rows are kept, and the demo accounts get their known
 * password back with a forced change, so a demo is always reproducible. Later phases add more
 * seed steps (stock, promotions, history) on top of this one.
 */
export async function seedBase(db: Db): Promise<SeedSummary> {
  const context: RequestContext = { requestId: 'seed', ip: null, actorUserId: null };
  const demoHash = await hashPassword(DEMO_PASSWORD);

  const accounts = [
    ...DEMO_SPV.map((u) => ({ ...u, role: 'spv' as const })),
    ...DEMO_BA.map(([username, fullName]) => ({ username, fullName, role: 'sales' as const })),
  ];
  for (const account of accounts) {
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, account.username));
    if (existing) {
      await db
        .update(users)
        .set({ passwordHash: demoHash, mustChangePassword: true, isActive: true })
        .where(eq(users.id, existing.id));
    } else {
      const created = await createUser(db, context, account);
      await db
        .update(users)
        .set({ passwordHash: demoHash, mustChangePassword: true })
        .where(eq(users.id, created.user.id));
    }
  }

  for (const outlet of DEMO_OUTLETS) {
    const [existing] = await db
      .select({ id: outlets.id })
      .from(outlets)
      .where(eq(outlets.code, outlet.code));
    if (!existing) await createOutlet(db, context, outlet);
  }

  const csv = readFileSync('data/products.sample.csv', 'utf8');
  const result = await importProducts(db, context, csv, false);
  if (!result.ok) {
    throw new Error(`products.sample.csv has issues: ${JSON.stringify(result.issues.slice(0, 3))}`);
  }

  await seedPromotions(db);
  await seedTargets(db);
  await db.update(appSettings).set({ value: true }).where(eq(appSettings.key, 'is_demo_data'));

  return {
    users: accounts.length,
    outlets: DEMO_OUTLETS.length,
    products: result.created + result.updated + result.unchanged,
    demoPassword: DEMO_PASSWORD,
  };
}
