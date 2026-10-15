import { asc, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { newId } from '../db/ids';
import { products, promotions, users } from '../db/schema';

type Demo = {
  name: string;
  description: string;
  type: string;
  params: Record<string, unknown>;
  priority: number;
  stackingMode: 'EXCLUSIVE' | 'STACKABLE';
  status?: 'active' | 'paused' | 'expired';
  /** Days before now that the promotion ended; omitted means it runs for another year. */
  endedDaysAgo?: number;
  maxTotalUses?: number;
};

/**
 * Demo promotions: one of each of the nine types, plus a paused and an expired one, with
 * overlaps that exercise exclusive against stackable (the tiered moisturizer promotion with the
 * stackable amount off, and the basket percent that stacks on whatever the lines left).
 *
 * They start 70 days back so the 60 day demo history can use them, and they are kept in step
 * by name: re-running moves the period forward so a demo never runs dry. The builder for
 * supervisors edits the same rows.
 */
export async function seedPromotions(db: Db, now = new Date()): Promise<number> {
  const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.username, 'spv1'));
  if (!owner) return 0;

  const all = await db
    .select({ id: products.id, sku: products.skuCode, category: products.category })
    .from(products)
    .where(eq(products.isActive, true))
    .orderBy(asc(products.sortOrder), asc(products.skuCode));
  const inCategory = (category: string) => all.filter((p) => p.category === category);
  const gift = inCategory('Perawatan Bibir')[0];
  const [bundleA, bundleB] = inCategory('Pembersih');

  const demos: Demo[] = [
    {
      name: 'Diskon Serum 10%',
      description: 'Diskon 10 persen untuk semua serum.',
      type: 'PERCENT_OFF',
      params: { percent: '10', categories: ['Serum'] },
      priority: 10,
      stackingMode: 'EXCLUSIVE',
    },
    {
      name: 'Potongan Pelembap Rp 15.000',
      description: 'Potongan Rp 15.000 per pelembap, bisa digabung dengan promo bertingkat.',
      type: 'AMOUNT_OFF_PER_UNIT',
      params: { amount: 15_000, categories: ['Pelembap'] },
      priority: 15,
      stackingMode: 'STACKABLE',
    },
    {
      name: 'Harga Spesial Higiene',
      description: 'Produk higiene dijual Rp 60.000 per unit.',
      type: 'FIXED_UNIT_PRICE',
      params: { unitPrice: 60_000, categories: ['Higiene'] },
      priority: 12,
      stackingMode: 'EXCLUSIVE',
    },
    {
      name: 'Makin Banyak Makin Hemat Pelembap',
      description: 'Beli 2 hemat 5 persen, beli 3 hemat 10 persen.',
      type: 'TIERED_QTY',
      params: {
        categories: ['Pelembap'],
        tiers: [
          { minQty: 2, percent: '5' },
          { minQty: 3, percent: '10' },
        ],
      },
      priority: 14,
      stackingMode: 'EXCLUSIVE',
    },
    {
      name: 'Beli 2 Gratis 1 Tabir Surya',
      description: 'Beli 2 tabir surya, 1 yang termurah gratis.',
      type: 'BUY_X_GET_Y',
      params: { buyQty: 2, getQty: 1, repeatable: true, categories: ['Tabir Surya'] },
      priority: 5,
      stackingMode: 'EXCLUSIVE',
    },
    ...(bundleA && bundleB
      ? [
          {
            name: 'Paket Pembersih Hemat',
            description: 'Dua pembersih pilihan dengan harga paket Rp 250.000.',
            type: 'BUNDLE_PRICE',
            params: {
              items: [
                { productId: bundleA.id, qty: 1 },
                { productId: bundleB.id, qty: 1 },
              ],
              bundlePrice: 250_000,
              repeatable: true,
            },
            priority: 6,
            stackingMode: 'EXCLUSIVE' as const,
          },
        ]
      : []),
    {
      name: 'Hemat Belanja Rp 50.000',
      description: 'Potongan Rp 50.000 untuk belanja mulai Rp 600.000.',
      type: 'BASKET_AMOUNT',
      params: { amount: 50_000, minSubtotal: 600_000 },
      priority: 20,
      stackingMode: 'EXCLUSIVE',
    },
    {
      name: 'Bonus Belanja 5%',
      description: 'Tambahan 5 persen untuk belanja mulai Rp 1.000.000, maksimal Rp 150.000.',
      type: 'BASKET_PERCENT',
      params: { percent: '5', minSubtotal: 1_000_000, maxDiscount: 150_000 },
      priority: 25,
      stackingMode: 'STACKABLE',
    },
    ...(gift
      ? [
          {
            name: 'Gratis Perawatan Bibir',
            description: 'Gratis 1 perawatan bibir untuk belanja mulai Rp 800.000.',
            type: 'GIFT_WITH_PURCHASE',
            params: { giftProductId: gift.id, giftQty: 1, minSubtotal: 800_000 },
            priority: 30,
            stackingMode: 'STACKABLE' as const,
          },
        ]
      : []),
    {
      name: 'Diskon Anti Jerawat 15% (dijeda)',
      description: 'Dijeda sampai stok baru tiba.',
      type: 'PERCENT_OFF',
      params: { percent: '15', categories: ['Anti Jerawat'] },
      priority: 40,
      stackingMode: 'EXCLUSIVE',
      status: 'paused',
    },
    {
      name: 'Promo Akhir Tahun Lalu',
      description: 'Sudah berakhir.',
      type: 'PERCENT_OFF',
      params: { percent: '20', categories: ['Tabir Surya'] },
      priority: 50,
      stackingMode: 'EXCLUSIVE',
      status: 'expired',
      endedDaysAgo: 5,
    },
  ];

  const day = 86_400_000;
  const startsAt = new Date(now.getTime() - 70 * day);
  for (const demo of demos) {
    const status = demo.status ?? 'active';
    const endsAt = new Date(now.getTime() + (demo.endedDaysAgo ? -demo.endedDaysAgo : 365) * day);
    const [existing] = await db
      .select({ id: promotions.id })
      .from(promotions)
      .where(eq(promotions.name, demo.name));
    const values = {
      description: demo.description,
      type: demo.type,
      status,
      params: demo.params,
      startsAt,
      endsAt,
      priority: demo.priority,
      stackingMode: demo.stackingMode,
      maxTotalUses: demo.maxTotalUses ?? null,
    };
    if (existing) {
      await db.update(promotions).set(values).where(eq(promotions.id, existing.id));
    } else {
      await db.insert(promotions).values({
        id: newId(),
        name: demo.name,
        ...values,
        allOutlets: true,
        createdBy: owner.id,
      });
    }
  }
  return demos.length;
}
