import { and, desc, eq, isNull } from 'drizzle-orm';
import { addDays, businessDateOf, startOfBusinessDate } from '@/domain/dates';
import { AppError } from '@/domain/errors';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db } from '../db/client';
import { newId } from '../db/ids';
import { outletSessions, outlets, users } from '../db/schema';

type OutletRow = typeof outlets.$inferSelect;
export type ActiveOutlet = { outlet: OutletRow; since: Date };

/**
 * The outlet a BA is at now, or null. The rule (4.9) is lazy, with no cron: a session started on
 * an earlier Asia/Jakarta business day counts as ended, so the first open of each new day asks
 * again. An outlet that was deactivated since also counts as none.
 */
export async function getActiveOutlet(
  db: Db,
  userId: string,
  now: Date,
): Promise<ActiveOutlet | null> {
  const [row] = await db
    .select({ session: outletSessions, outlet: outlets })
    .from(outletSessions)
    .innerJoin(outlets, eq(outlets.id, outletSessions.outletId))
    .where(and(eq(outletSessions.userId, userId), isNull(outletSessions.endedAt)))
    .orderBy(desc(outletSessions.startedAt), desc(outletSessions.id))
    .limit(1);
  if (!row) return null;
  if (businessDateOf(row.session.startedAt) !== businessDateOf(now)) return null;
  if (!row.outlet.isActive) return null;
  return { outlet: row.outlet, since: row.session.startedAt };
}

/**
 * Chooses the outlet the BA works at now: ends the previous open session and starts a new one.
 * Choosing the outlet that is already active today changes nothing. The user row is locked first
 * so two taps at once cannot open two sessions.
 */
export async function selectOutlet(
  db: Db,
  context: RequestContext,
  userId: string,
  outletId: string,
  now: Date,
): Promise<ActiveOutlet> {
  return db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update');

    const [outlet] = await tx.select().from(outlets).where(eq(outlets.id, outletId));
    if (!outlet) throw new AppError('NOT_FOUND');
    if (!outlet.isActive) throw new AppError('OUTLET_NOT_ACTIVE');

    // The unique index allows at most one open session per user; read it directly rather than
    // inferring it from the latest rows, which is wrong when two requests carry out of order times.
    const stillOpen = await tx
      .select()
      .from(outletSessions)
      .where(and(eq(outletSessions.userId, userId), isNull(outletSessions.endedAt)))
      .orderBy(desc(outletSessions.startedAt));

    const current = stillOpen[0];
    if (
      current &&
      current.outletId === outletId &&
      businessDateOf(current.startedAt) === businessDateOf(now)
    ) {
      return { outlet, since: current.startedAt };
    }

    for (const session of stillOpen) {
      // A session left open from an earlier day ended at that day's midnight; today's ends now.
      const startDay = businessDateOf(session.startedAt);
      const dayEnd = startOfBusinessDate(addDays(startDay, 1));
      const ideal = Math.min(dayEnd.getTime(), now.getTime());
      const endedAt = new Date(Math.max(session.startedAt.getTime(), ideal)); // never before it began
      await tx.update(outletSessions).set({ endedAt }).where(eq(outletSessions.id, session.id));
    }

    // A request that raced ahead may have recorded a later time; keep the new session after it.
    const startedAt = new Date(
      Math.max(now.getTime(), ...stillOpen.map((s) => s.startedAt.getTime())),
    );
    await tx.insert(outletSessions).values({ id: newId(), userId, outletId, startedAt });
    await writeAudit(tx, context, {
      action: 'outlet.selected',
      entityType: 'outlet',
      entityId: outletId,
      before: current ? { outletId: current.outletId } : null,
      after: { outletId, code: outlet.code },
    });
    return { outlet, since: startedAt };
  });
}
