import { and, asc, eq } from 'drizzle-orm';
import { previousMonth, yearMonthOf } from '@/domain/dates';
import type { Db } from '../db/client';
import { newId } from '../db/ids';
import { products, salesTargetItems, salesTargets, users } from '../db/schema';

/**
 * Demo targets for the current and the previous month for every BA, with per SKU targets for the
 * first five BAs (so some are on track and some behind once there is sales history). Idempotent:
 * an existing target for a BA and month is left alone.
 */
export async function seedTargets(db: Db, now = new Date()): Promise<number> {
  const bas = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, 'sales'), eq(users.isActive, true)))
    .orderBy(asc(users.username));
  const skus = await db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.isActive, true))
    .orderBy(asc(products.sortOrder), asc(products.skuCode))
    .limit(6);

  const months = [yearMonthOf(now), previousMonth(yearMonthOf(now))];
  let created = 0;
  for (const [index, ba] of bas.entries()) {
    for (const month of months) {
      const [existing] = await db
        .select({ id: salesTargets.id })
        .from(salesTargets)
        .where(and(eq(salesTargets.userId, ba.id), eq(salesTargets.yearMonth, month)));
      if (existing) continue;
      const id = newId();
      await db.insert(salesTargets).values({
        id,
        userId: ba.id,
        yearMonth: month,
        revenueTarget: 20_000_000 + index * 1_500_000,
        qtyTarget: 120 + index * 10,
      });
      created += 1;
      if (index < 5 && skus.length > 0) {
        await db.insert(salesTargetItems).values(
          skus.map((sku, position) => ({
            targetId: id,
            productId: sku.id,
            qtyTarget: 10 + position * 2,
            revenueTarget: position % 2 === 0 ? (10 + position * 2) * 150_000 : null,
          })),
        );
      }
    }
  }
  return created;
}
