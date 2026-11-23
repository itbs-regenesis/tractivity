import { and, count, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { sales, users } from '../db/schema';
import { listKpis } from './kpi';

/** How far the installation is from "numbers that mean something" (D115). */
export type SetupStatus = {
  /** Active KPIs that already have at least one target. */
  kpisWithTarget: number;
  /** Active DA accounts, and how many of them have signed in at least once. */
  activeBas: number;
  signedInBas: number;
  /** Any sale at all, of any day. */
  hasSales: boolean;
};

/**
 * Worked out on the server when the Ringkasan page is built, so the checklist is in the first
 * HTML: no extra requests from the browser and nothing that jumps into place after the page loads.
 */
export async function getSetupStatus(db: Db, now: Date): Promise<SetupStatus> {
  const [kpis, [accounts], [anySale]] = await Promise.all([
    listKpis(db, false, now),
    db
      .select({ total: count(), signedIn: count(users.lastLoginAt) })
      .from(users)
      .where(and(eq(users.role, 'BA'), eq(users.isActive, true))),
    db.select({ id: sales.id }).from(sales).limit(1),
  ]);
  return {
    kpisWithTarget: kpis.filter((kpi) => kpi.isActive && kpi.targets.length > 0).length,
    activeBas: accounts?.total ?? 0,
    signedInBas: accounts?.signedIn ?? 0,
    hasSales: anySale !== undefined,
  };
}
