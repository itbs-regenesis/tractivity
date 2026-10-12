import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { newId } from '../db/ids';
import { products, promotions, users } from '../db/schema';

/**
 * Demo promotions, so a fresh install shows the engine at work. Idempotent by name: an existing
 * demo promotion is kept and its period is moved forward so the demo never runs out. The promotion
 * builder for supervisors arrives in a later phase; until then these are the only promotions.
 */
export async function seedPromotions(db: Db, now = new Date()): Promise<number> {
  const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.username, 'spv1'));
  if (!owner) return 0;
  const [lipBalm] = await db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.category, 'Perawatan Bibir'))
    .orderBy(products.skuCode)
    .limit(1);

  const startsAt = new Date(now.getTime() - 24 * 3_600_000);
  const endsAt = new Date(now.getTime() + 365 * 24 * 3_600_000);
  const demos = [
    {
      name: 'Diskon Serum 10%',
      description: 'Diskon 10 persen untuk semua serum.',
      type: 'PERCENT_OFF',
      params: { percent: '10', categories: ['Serum'] },
      priority: 10,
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
    {
      name: 'Hemat Belanja Rp 50.000',
      description: 'Potongan Rp 50.000 untuk belanja mulai Rp 600.000.',
      type: 'BASKET_AMOUNT',
      params: { amount: 50_000, minSubtotal: 600_000 },
      priority: 20,
      stackingMode: 'EXCLUSIVE',
    },
    ...(lipBalm
      ? [
          {
            name: 'Gratis Perawatan Bibir',
            description: 'Gratis 1 perawatan bibir untuk belanja mulai Rp 800.000.',
            type: 'GIFT_WITH_PURCHASE',
            params: { giftProductId: lipBalm.id, giftQty: 1, minSubtotal: 800_000 },
            priority: 30,
            stackingMode: 'STACKABLE',
          },
        ]
      : []),
  ];

  for (const demo of demos) {
    const [existing] = await db
      .select({ id: promotions.id })
      .from(promotions)
      .where(eq(promotions.name, demo.name));
    if (existing) {
      await db
        .update(promotions)
        .set({ status: 'active', startsAt, endsAt, params: demo.params })
        .where(eq(promotions.id, existing.id));
    } else {
      await db.insert(promotions).values({
        id: newId(),
        ...demo,
        status: 'active',
        startsAt,
        endsAt,
        allOutlets: true,
        createdBy: owner.id,
      });
    }
  }
  return demos.length;
}
