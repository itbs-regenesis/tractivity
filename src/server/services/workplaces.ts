import { and, asc, eq, inArray } from 'drizzle-orm';
import type { UserRole } from '@/domain/enums';
import { AppError } from '@/domain/errors';
import type { WorkplacesDto } from '@/lib/api-schemas';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db, Tx } from '../db/client';
import { baOutlets, baRegions, outlets, regions, users } from '../db/schema';
import { assertCanManage } from './users';

/*
 * Where a DA may work (Revision 9, D167). The Manager (or the Superadmin, or the SPV, who manages DA
 * accounts) assigns any number of stores in any regions. Opening a work day is allowed only at one
 * of them. A DA with no assigned store falls back to the stores of the main region, so an
 * installation that has not assigned anything yet keeps working exactly as before.
 */

export type Workplace = {
  id: string;
  name: string;
  guardianName: string;
  city: string;
  regionId: string;
  regionName: string;
};

export type WorkplaceSource = 'ASSIGNED' | 'REGION' | 'NONE';

const columns = {
  id: outlets.id,
  name: outlets.name,
  guardianName: outlets.guardianName,
  city: outlets.city,
  regionId: regions.id,
  regionName: regions.name,
};

/** The active stores this DA may open a work day at, and where that list comes from. */
export async function workplacesOf(
  db: Db | Tx,
  baId: string,
): Promise<{ source: WorkplaceSource; outlets: Workplace[] }> {
  const assigned = await db
    .select(columns)
    .from(baOutlets)
    .innerJoin(outlets, eq(outlets.id, baOutlets.outletId))
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .where(and(eq(baOutlets.baId, baId), eq(outlets.isActive, true)))
    .orderBy(asc(regions.name), asc(outlets.name));
  const [anyRow] = await db
    .select({ id: baOutlets.outletId })
    .from(baOutlets)
    .where(eq(baOutlets.baId, baId))
    .limit(1);
  // assignments exist (even if every one of those stores was later switched off): they decide
  if (anyRow) return { source: 'ASSIGNED', outlets: assigned };

  const [home] = await db
    .select({ regionId: baRegions.regionId })
    .from(baRegions)
    .where(eq(baRegions.baId, baId));
  if (!home) return { source: 'NONE', outlets: [] };
  const inRegion = await db
    .select(columns)
    .from(outlets)
    .innerJoin(regions, eq(regions.id, outlets.regionId))
    .where(and(eq(outlets.regionId, home.regionId), eq(outlets.isActive, true)))
    .orderBy(asc(outlets.name));
  return { source: 'REGION', outlets: inRegion };
}

/** The assignment as the Pengguna page shows it. */
export async function getWorkplaces(
  db: Db,
  actor: { id: string; role: UserRole },
  baId: string,
): Promise<WorkplacesDto> {
  const [target] = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.id, baId));
  if (!target) throw new AppError('NOT_FOUND');
  assertCanManage(actor, target.role as UserRole);
  if (target.role !== 'BA') throw new AppError('VALIDATION_FAILED');
  const places = await workplacesOf(db, baId);
  return {
    baId,
    source: places.source,
    outlets: places.outlets.map((o) => ({
      outletId: o.id,
      outletName: o.name,
      guardianName: o.guardianName,
      city: o.city,
      regionName: o.regionName,
    })),
  };
}

/**
 * Replaces the stores of a DA. An empty list removes every assignment (the DA then falls back to
 * the main region, or has nowhere to work). The main region is set from the stores when the DA has
 * none yet: the region with the most assigned stores, so reports can still group the DA. Audited
 * with the stores before and after.
 */
export async function setWorkplaces(
  db: Db,
  context: RequestContext,
  actor: { id: string; role: UserRole },
  baId: string,
  outletIds: readonly string[],
): Promise<WorkplacesDto> {
  const wanted = [...new Set(outletIds)];
  await db.transaction(async (tx) => {
    const [target] = await tx
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(eq(users.id, baId))
      .for('update');
    if (!target) throw new AppError('NOT_FOUND');
    assertCanManage(actor, target.role as UserRole);
    if (target.role !== 'BA') {
      throw new AppError('VALIDATION_FAILED', { fields: [{ path: 'baId', message: 'not_a_ba' }] });
    }
    const found =
      wanted.length === 0
        ? []
        : await tx
            .select({ id: outlets.id, regionId: outlets.regionId, isActive: outlets.isActive })
            .from(outlets)
            .where(inArray(outlets.id, wanted));
    if (found.length !== wanted.length) {
      throw new AppError('VALIDATION_FAILED', {
        fields: [{ path: 'outletIds', message: 'unknown' }],
      });
    }
    const before = (
      await tx.select({ id: baOutlets.outletId }).from(baOutlets).where(eq(baOutlets.baId, baId))
    ).map((r) => r.id);
    const keep = new Set(wanted);
    const removed = before.filter((id) => !keep.has(id));
    const added = wanted.filter((id) => !before.includes(id));
    if (removed.length > 0) {
      await tx
        .delete(baOutlets)
        .where(and(eq(baOutlets.baId, baId), inArray(baOutlets.outletId, removed)));
    }
    if (added.length > 0) {
      await tx
        .insert(baOutlets)
        .values(
          added.map((outletId) => ({
            baId,
            outletId,
            createdBy: context.actorUserId,
          })),
        )
        .onConflictDoNothing();
    }

    // reports group a DA by the main region: set one from the stores when there is none
    const [home] = await tx
      .select({ regionId: baRegions.regionId })
      .from(baRegions)
      .where(eq(baRegions.baId, baId));
    let regionSet: string | null = null;
    if (!home && found.length > 0) {
      const tally = new Map<string, number>();
      for (const o of found) tally.set(o.regionId, (tally.get(o.regionId) ?? 0) + 1);
      const [best] = [...tally.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      if (best) {
        regionSet = best[0];
        await tx.insert(baRegions).values({ baId, regionId: best[0] }).onConflictDoNothing();
      }
    }

    if (removed.length > 0 || added.length > 0 || regionSet) {
      await writeAudit(tx, context, {
        action: 'user.workplaces_set',
        entityType: 'user',
        entityId: baId,
        before: { outletIds: before },
        after: { outletIds: wanted, added: added.length, removed: removed.length, regionSet },
      });
    }
  });
  return getWorkplaces(db, actor, baId);
}

/** How many stores each DA has assigned, for the list of accounts. */
export async function workplaceCounts(db: Db, baIds: readonly string[]) {
  if (baIds.length === 0) return new Map<string, number>();
  const rows = await db
    .select({ baId: baOutlets.baId, outletId: baOutlets.outletId })
    .from(baOutlets)
    .where(inArray(baOutlets.baId, [...baIds]));
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.baId, (counts.get(r.baId) ?? 0) + 1);
  return counts;
}

// ---- loading the assignments from the coverage sheet (pnpm assign:stores) ----------------------

export type CoverageRow = { store: string; area: string; ba: string };

export type WorkplacePlan = {
  das: Array<{
    sheetName: string;
    username: string;
    baId: string | null;
    fullName: string | null;
    outletIds: string[];
    stores: string[];
    unknownStores: string[];
    current: number;
    unchanged: boolean;
  }>;
  /** Active DA accounts the sheet gives no store: they keep what they have. */
  notInSheet: Array<{ username: string; fullName: string; current: number }>;
};

/**
 * Matches the sheet to the database: a DA by the username made from the name in the sheet
 * ("BOBI SAKADEWO" becomes bobi.sakadewo), a store by its Guardian name, else by our name.
 * Writes nothing.
 */
export async function planWorkplaces(
  db: Db,
  rows: readonly CoverageRow[],
  usernameOf: (sheetName: string) => string,
): Promise<WorkplacePlan> {
  const [people, stores, assigned] = await Promise.all([
    db
      .select({ id: users.id, username: users.username, fullName: users.fullName })
      .from(users)
      .where(and(eq(users.role, 'BA'), eq(users.isActive, true), eq(users.isDummy, false))),
    db
      .select({ id: outlets.id, name: outlets.name, guardianName: outlets.guardianName })
      .from(outlets)
      .where(eq(outlets.isActive, true)),
    db.select({ baId: baOutlets.baId, outletId: baOutlets.outletId }).from(baOutlets),
  ]);
  const key = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ');
  const byGuardian = new Map(stores.map((s) => [key(s.guardianName), s.id]));
  const byName = new Map(stores.map((s) => [key(s.name), s.id]));
  const currentOf = (baId: string) => assigned.filter((a) => a.baId === baId);

  const groups = new Map<string, CoverageRow[]>();
  for (const row of rows) {
    if (row.ba.trim() === '') continue;
    const list = groups.get(row.ba.trim()) ?? [];
    list.push(row);
    groups.set(row.ba.trim(), list);
  }
  const das: WorkplacePlan['das'] = [];
  for (const [sheetName, list] of groups) {
    const username = usernameOf(sheetName);
    const person = people.find((p) => p.username.toLowerCase() === username.toLowerCase());
    const outletIds: string[] = [];
    const unknownStores: string[] = [];
    for (const row of list) {
      const id = byGuardian.get(key(row.store)) ?? byName.get(key(row.store));
      if (id) {
        if (!outletIds.includes(id)) outletIds.push(id);
      } else unknownStores.push(row.store);
    }
    const current = person ? currentOf(person.id).map((a) => a.outletId) : [];
    das.push({
      sheetName,
      username,
      baId: person?.id ?? null,
      fullName: person?.fullName ?? null,
      outletIds,
      stores: list.map((r) => r.store),
      unknownStores,
      current: current.length,
      unchanged:
        current.length === outletIds.length && outletIds.every((id) => current.includes(id)),
    });
  }
  const covered = new Set(das.map((d) => d.baId).filter(Boolean));
  const notInSheet = people
    .filter((p) => !covered.has(p.id))
    .map((p) => ({ username: p.username, fullName: p.fullName, current: currentOf(p.id).length }));
  return { das, notInSheet };
}
