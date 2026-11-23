import { eq } from 'drizzle-orm';
import {
  lacksRegenesisName,
  type NameEntity,
  type NameFileRead,
  type NameKind,
  type NamePlan,
  planNames,
  readNameFile,
} from '@/domain/master-names';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db, Tx } from '../db/client';
import { outlets, products } from '../db/schema';

/** An item of the master data with the extra column the template shows (city or range). */
export type NameItem = NameEntity & { extra: string };

export async function loadNameItems(db: Db | Tx, kind: NameKind): Promise<NameItem[]> {
  if (kind === 'OUTLET') {
    const rows = await db
      .select({
        id: outlets.id,
        name: outlets.name,
        guardianName: outlets.guardianName,
        extra: outlets.city,
      })
      .from(outlets);
    return rows;
  }
  const rows = await db
    .select({
      id: products.id,
      name: products.name,
      guardianName: products.guardianName,
      extra: products.range,
    })
    .from(products);
  return rows;
}

export type MasterNamesPlan = { read: NameFileRead; plan: NamePlan; total: number };

/** Reads a names file and plans what it would change, without writing anything. */
export async function planMasterNames(
  db: Db | Tx,
  kind: NameKind,
  csv: string,
): Promise<MasterNamesPlan> {
  const items = await loadNameItems(db, kind);
  const read = readNameFile(csv);
  return { read, plan: planNames(read.rows, items), total: items.length };
}

const ACTION: Record<NameKind, { action: string; entity: string }> = {
  OUTLET: { action: 'outlet.renamed', entity: 'outlet' },
  PRODUCT: { action: 'product.renamed', entity: 'product' },
};

/**
 * Applies a plan in one transaction, one audit entry per renamed item. Refuses a plan that is not
 * ok (a duplicate in the file or a name that two items would share). Safe to run again: a name that
 * is already set is not in the plan.
 */
export async function applyMasterNames(
  db: Db,
  context: RequestContext,
  kind: NameKind,
  plan: NamePlan,
): Promise<{ renamed: number }> {
  if (!plan.ok) throw new Error('the plan has duplicates and cannot be applied');
  return db.transaction(async (tx) => {
    for (const set of plan.sets) {
      if (kind === 'OUTLET') {
        await tx.update(outlets).set({ name: set.to }).where(eq(outlets.id, set.id));
      } else {
        await tx.update(products).set({ name: set.to }).where(eq(products.id, set.id));
      }
      await writeAudit(tx, context, {
        action: ACTION[kind].action,
        entityType: ACTION[kind].entity,
        entityId: set.id,
        before: { name: set.from },
        after: { name: set.to, guardianName: set.guardianName },
        reason: 'Regenesis name set by master:names',
      });
    }
    return { renamed: plan.sets.length };
  });
}

/**
 * The seed variant: sets our name only where it still equals the Guardian name, so a name a Manager
 * chose later is never overwritten when the seed runs again. Returns how many names it set.
 */
export async function seedProductNames(
  db: Db,
  context: RequestContext,
  csv: string,
): Promise<{ set: number; unknown: number }> {
  const { read, plan } = await planMasterNames(db, 'PRODUCT', csv);
  if (read.fileIssues.length > 0) throw new Error(read.fileIssues.join(' '));
  const items = await loadNameItems(db, 'PRODUCT');
  const lacking = new Set(items.filter(lacksRegenesisName).map((i) => i.id));
  const only: NamePlan = { ...plan, sets: plan.sets.filter((s) => lacking.has(s.id)), ok: true };
  const { renamed } = await applyMasterNames(db, context, 'PRODUCT', only);
  return { set: renamed, unknown: plan.unknownGuardian.length };
}
