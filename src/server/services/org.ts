import { and, asc, count, eq, gt, ilike, or, type SQL, sql } from 'drizzle-orm';
import { AppError } from '@/domain/errors';
import {
  type BaImportRow,
  type ImportIssue,
  type OutletImportRow,
  parseBaCsv,
  parseOutletCsv,
  parseRegionCsv,
} from '@/domain/imports';
import type { ImportResultDto, OutletDto, RegionDto } from '@/lib/api-schemas';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db, Tx } from '../db/client';
import { PG_UNIQUE_VIOLATION, pgCode, pgConstraint } from '../db/errors';
import { newId } from '../db/ids';
import { baRegions, outlets, regions, users } from '../db/schema';
import { decodeCursor, encodeCursor } from '../http/cursor';
import { rollbackWith, transactional } from './dry-run';
import { likePattern } from './search';
import { type Actor, createUser, updateUser } from './users';

// ---- regions ----------------------------------------------------------------------------------

type RegionRow = typeof regions.$inferSelect;

async function regionDto(db: Db | Tx, row: RegionRow): Promise<RegionDto> {
  const [{ outlets: outletCount } = { outlets: 0 }] = await db
    .select({ outlets: count() })
    .from(outlets)
    .where(eq(outlets.regionId, row.id));
  const [{ bas: baCount } = { bas: 0 }] = await db
    .select({ bas: count() })
    .from(baRegions)
    .innerJoin(users, eq(users.id, baRegions.baId))
    .where(and(eq(baRegions.regionId, row.id), eq(users.isActive, true)));
  return {
    id: row.id,
    name: row.name,
    isActive: row.isActive,
    outletCount,
    baCount,
    isDummy: row.isDummy,
  };
}

export async function listRegions(db: Db, includeInactive = false): Promise<RegionDto[]> {
  const rows = await db
    .select()
    .from(regions)
    .where(includeInactive ? undefined : eq(regions.isActive, true))
    .orderBy(asc(regions.name));
  const outletCounts = new Map(
    (
      await db.select({ id: outlets.regionId, n: count() }).from(outlets).groupBy(outlets.regionId)
    ).map((r) => [r.id, r.n]),
  );
  const baCounts = new Map(
    (
      await db
        .select({ id: baRegions.regionId, n: count() })
        .from(baRegions)
        .innerJoin(users, eq(users.id, baRegions.baId))
        .where(eq(users.isActive, true))
        .groupBy(baRegions.regionId)
    ).map((r) => [r.id, r.n]),
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    isActive: row.isActive,
    outletCount: outletCounts.get(row.id) ?? 0,
    baCount: baCounts.get(row.id) ?? 0,
    isDummy: row.isDummy,
  }));
}

/** A duplicate name: ours or Guardian's, told apart by the index that refused it. */
function conflictOutlet(error: unknown): never {
  if (pgCode(error) === PG_UNIQUE_VIOLATION) {
    const constraint = pgConstraint(error) ?? '';
    throw new AppError('CONFLICT', {
      field: constraint.includes('guardian') ? 'guardianName' : 'name',
    });
  }
  throw error;
}

function conflictOn(field: string, error: unknown): never {
  if (pgCode(error) === PG_UNIQUE_VIOLATION) throw new AppError('CONFLICT', { field });
  throw error;
}

export async function createRegion(
  db: Db,
  context: RequestContext,
  input: { name: string },
  extra: { isDummy?: boolean } = {},
): Promise<RegionDto> {
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(regions)
        .values({ id: newId(), name: input.name, isDummy: extra.isDummy ?? false })
        .returning();
      if (!row) throw new Error('insert returned no row');
      await writeAudit(tx, context, {
        action: 'region.created',
        entityType: 'region',
        entityId: row.id,
        after: { name: row.name },
      });
      return regionDto(tx, row);
    });
  } catch (error) {
    return conflictOn('name', error);
  }
}

export async function updateRegion(
  db: Db,
  context: RequestContext,
  id: string,
  patch: { name?: string | undefined; isActive?: boolean | undefined },
): Promise<RegionDto> {
  try {
    return await db.transaction(async (tx) => {
      const [before] = await tx.select().from(regions).where(eq(regions.id, id)).for('update');
      if (!before) throw new AppError('NOT_FOUND');
      const set: Partial<typeof regions.$inferInsert> = {};
      if (patch.name !== undefined) set.name = patch.name;
      if (patch.isActive !== undefined) set.isActive = patch.isActive;
      const [after] =
        Object.keys(set).length > 0
          ? await tx.update(regions).set(set).where(eq(regions.id, id)).returning()
          : [before];
      if (!after) throw new AppError('NOT_FOUND');
      await writeAudit(tx, context, {
        action: 'region.updated',
        entityType: 'region',
        entityId: id,
        before: { name: before.name, isActive: before.isActive },
        after: { name: after.name, isActive: after.isActive },
      });
      return regionDto(tx, after);
    });
  } catch (error) {
    return conflictOn('name', error);
  }
}

// ---- outlets ----------------------------------------------------------------------------------

type OutletJoin = { outlet: typeof outlets.$inferSelect; regionName: string };

export const toOutletDto = ({ outlet, regionName }: OutletJoin): OutletDto => ({
  id: outlet.id,
  regionId: outlet.regionId,
  regionName,
  name: outlet.name,
  guardianName: outlet.guardianName,
  city: outlet.city,
  opensAt: outlet.opensAt,
  closesAt: outlet.closesAt,
  isActive: outlet.isActive,
  isDummy: outlet.isDummy,
});

const outletSelect = (db: Db | Tx) =>
  db
    .select({ outlet: outlets, regionName: regions.name })
    .from(outlets)
    .innerJoin(regions, eq(regions.id, outlets.regionId));

export async function listOutlets(
  db: Db,
  options: {
    q?: string | undefined;
    regionId?: string | undefined;
    includeInactive: boolean;
    limit: number;
    cursor?: string | undefined;
  },
): Promise<{ items: OutletDto[]; nextCursor: string | null }> {
  const conditions: SQL[] = [];
  if (!options.includeInactive) conditions.push(eq(outlets.isActive, true));
  if (options.regionId) conditions.push(eq(outlets.regionId, options.regionId));
  if (options.q) {
    const pattern = likePattern(options.q);
    // either name finds the outlet (D149)
    const match = or(
      ilike(outlets.name, pattern),
      ilike(outlets.guardianName, pattern),
      ilike(outlets.city, pattern),
    );
    if (match) conditions.push(match);
  }
  if (options.cursor) {
    const [name, id] = decodeCursor(options.cursor, 2) as [string, string];
    const after = or(gt(outlets.name, name), and(eq(outlets.name, name), gt(outlets.id, id)));
    if (after) conditions.push(after);
  }
  const rows = await outletSelect(db)
    .where(and(...conditions))
    .orderBy(asc(outlets.name), asc(outlets.id))
    .limit(options.limit + 1);
  const hasMore = rows.length > options.limit;
  const pageRows = hasMore ? rows.slice(0, options.limit) : rows;
  const last = pageRows[pageRows.length - 1];
  return {
    items: pageRows.map(toOutletDto),
    nextCursor: hasMore && last ? encodeCursor([last.outlet.name, last.outlet.id]) : null,
  };
}

export async function createOutlet(
  db: Db,
  context: RequestContext,
  input: {
    regionId: string;
    name: string;
    guardianName?: string | undefined;
    city: string;
    opensAt?: string | null | undefined;
    closesAt?: string | null | undefined;
  },
  extra: { isDummy?: boolean } = {},
): Promise<OutletDto> {
  try {
    return await db.transaction(async (tx) => {
      const id = newId();
      await tx.insert(outlets).values({
        id,
        regionId: input.regionId,
        name: input.name,
        guardianName: input.guardianName ?? input.name,
        city: input.city,
        opensAt: input.opensAt ?? null,
        closesAt: input.closesAt ?? null,
        isDummy: extra.isDummy ?? false,
      });
      const [row] = await outletSelect(tx).where(eq(outlets.id, id));
      if (!row) throw new Error('insert returned no row');
      await writeAudit(tx, context, {
        action: 'outlet.created',
        entityType: 'outlet',
        entityId: id,
        after: {
          name: row.outlet.name,
          guardianName: row.outlet.guardianName,
          regionId: row.outlet.regionId,
        },
      });
      return toOutletDto(row);
    });
  } catch (error) {
    if (pgCode(error) === '23503') {
      throw new AppError('VALIDATION_FAILED', {
        fields: [{ path: 'regionId', message: 'unknown' }],
      });
    }
    return conflictOutlet(error);
  }
}

export async function updateOutlet(
  db: Db,
  context: RequestContext,
  id: string,
  patch: {
    regionId?: string | undefined;
    name?: string | undefined;
    guardianName?: string | undefined;
    /** Required when the Guardian name changes: it is the key of the reconciliation. */
    reason?: string | undefined;
    city?: string | undefined;
    opensAt?: string | null | undefined;
    closesAt?: string | null | undefined;
    isActive?: boolean | undefined;
  },
): Promise<OutletDto> {
  try {
    return await db.transaction(async (tx) => {
      const [before] = await outletSelect(tx)
        .where(eq(outlets.id, id))
        .for('update', { of: outlets });
      if (!before) throw new AppError('NOT_FOUND');
      const set: Partial<typeof outlets.$inferInsert> = {};
      if (patch.regionId !== undefined) set.regionId = patch.regionId;
      if (patch.name !== undefined) set.name = patch.name;
      const guardianChanged =
        patch.guardianName !== undefined && patch.guardianName !== before.outlet.guardianName;
      if (guardianChanged && !patch.reason) {
        throw new AppError('VALIDATION_FAILED', {
          fields: [{ path: 'reason', message: 'required' }],
        });
      }
      if (guardianChanged && patch.guardianName !== undefined)
        set.guardianName = patch.guardianName;
      if (patch.city !== undefined) set.city = patch.city;
      if (patch.opensAt !== undefined) set.opensAt = patch.opensAt;
      if (patch.closesAt !== undefined) set.closesAt = patch.closesAt;
      if (patch.isActive !== undefined) set.isActive = patch.isActive;
      if (Object.keys(set).length > 0) await tx.update(outlets).set(set).where(eq(outlets.id, id));
      const [after] = await outletSelect(tx).where(eq(outlets.id, id));
      if (!after) throw new AppError('NOT_FOUND');
      await writeAudit(tx, context, {
        action: 'outlet.updated',
        entityType: 'outlet',
        entityId: id,
        before: toOutletDto(before),
        after: toOutletDto(after),
        reason: guardianChanged ? (patch.reason ?? null) : null,
      });
      return toOutletDto(after);
    });
  } catch (error) {
    if (pgCode(error) === '23503') {
      throw new AppError('VALIDATION_FAILED', {
        fields: [{ path: 'regionId', message: 'unknown' }],
      });
    }
    return conflictOutlet(error);
  }
}

/** The region a BA belongs to, or null when none is set yet. */
export async function regionOfBa(db: Db | Tx, baId: string) {
  const [row] = await db
    .select({ id: regions.id, name: regions.name })
    .from(baRegions)
    .innerJoin(regions, eq(regions.id, baRegions.regionId))
    .where(eq(baRegions.baId, baId));
  return row ?? null;
}

// ---- CSV imports (Manager) ---------------------------------------------------------------------

const emptyResult = (issues: ImportIssue[]): ImportResultDto => ({
  created: 0,
  updated: 0,
  issues,
  credentials: [],
});

export async function importRegions(
  db: Db,
  context: RequestContext,
  csv: string,
  dryRun: boolean,
): Promise<ImportResultDto> {
  const parsed = parseRegionCsv(csv);
  if (parsed.issues.length > 0) return emptyResult(parsed.issues);
  return transactional(db, dryRun, async (tx) => {
    let created = 0;
    for (const row of parsed.rows) {
      const [exists] = await tx
        .select({ id: regions.id })
        .from(regions)
        .where(sql`lower(${regions.name}) = ${row.name.toLowerCase()}`);
      if (exists) continue;
      await tx.insert(regions).values({ id: newId(), name: row.name });
      created++;
    }
    await writeAudit(tx, context, {
      action: 'region.imported',
      entityType: 'region',
      after: { rows: parsed.rows.length, created, dryRun },
    });
    return { created, updated: 0, issues: [], credentials: [] };
  });
}

async function regionIdByName(tx: Db | Tx, name: string): Promise<string | null> {
  const [row] = await tx
    .select({ id: regions.id })
    .from(regions)
    .where(sql`lower(${regions.name}) = ${name.toLowerCase()}`);
  return row?.id ?? null;
}

export async function importOutlets(
  db: Db,
  context: RequestContext,
  csv: string,
  dryRun: boolean,
): Promise<ImportResultDto> {
  const parsed = parseOutletCsv(csv);
  if (parsed.issues.length > 0) return emptyResult(parsed.issues);
  return transactional(db, dryRun, async (tx) => {
    const issues: ImportIssue[] = [];
    let created = 0;
    let updated = 0;
    for (const row of parsed.rows as Array<OutletImportRow & { line: number }>) {
      const regionId = await regionIdByName(tx, row.region);
      if (!regionId) {
        issues.push({ line: row.line, field: 'region', code: 'unknown_region' });
        continue;
      }
      const [exists] = await tx
        .select({ id: outlets.id })
        .from(outlets)
        .where(sql`lower(${outlets.guardianName}) = ${row.guardianName.toLowerCase()}`);
      const values = {
        regionId,
        ...(row.name !== null && { name: row.name }),
        city: row.city,
        opensAt: row.opensAt,
        closesAt: row.closesAt,
        isActive: row.isActive,
      };
      if (exists) {
        await tx.update(outlets).set(values).where(eq(outlets.id, exists.id));
        updated++;
      } else {
        await tx.insert(outlets).values({
          id: newId(),
          ...values,
          name: row.name ?? row.guardianName,
          guardianName: row.guardianName,
        });
        created++;
      }
    }
    if (issues.length > 0) rollbackWith({ created: 0, updated: 0, issues, credentials: [] });
    await writeAudit(tx, context, {
      action: 'outlet.imported',
      entityType: 'outlet',
      after: { rows: parsed.rows.length, created, updated, dryRun },
    });
    return { created, updated, issues: [], credentials: [] };
  });
}

export async function importBas(
  db: Db,
  context: RequestContext,
  actor: Actor,
  csv: string,
  dryRun: boolean,
  now: Date,
): Promise<ImportResultDto> {
  const parsed = parseBaCsv(csv);
  if (parsed.issues.length > 0) return emptyResult(parsed.issues);

  const issues: ImportIssue[] = [];
  let created = 0;
  let updated = 0;
  const credentials: ImportResultDto['credentials'] = [];
  for (const row of parsed.rows as Array<BaImportRow & { line: number }>) {
    const regionId = await regionIdByName(db, row.region);
    if (!regionId) {
      issues.push({ line: row.line, field: 'region', code: 'unknown_region' });
      continue;
    }
    const [existing] = await db
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(eq(users.username, row.username));
    if (existing && existing.role !== 'BA') {
      issues.push({ line: row.line, field: 'username', code: 'not_a_ba' });
      continue;
    }
    if (dryRun) {
      if (existing) updated++;
      else created++;
      continue;
    }
    try {
      if (existing) {
        await updateUser(
          db,
          context,
          actor,
          existing.id,
          { fullName: row.fullName, email: row.email, phone: row.phone, regionId },
          now,
        );
        updated++;
      } else {
        const result = await createUser(db, context, actor, {
          username: row.username,
          fullName: row.fullName,
          email: row.email,
          phone: row.phone,
          role: 'BA',
          regionId,
        });
        credentials.push({ username: row.username, temporaryPassword: result.temporaryPassword });
        created++;
      }
    } catch (error) {
      if (error instanceof AppError && error.code === 'CONFLICT') {
        issues.push({
          line: row.line,
          field: String(error.details.field ?? 'username'),
          code: 'already_used',
        });
      } else {
        throw error;
      }
    }
  }
  if (!dryRun) {
    await writeAudit(db, context, {
      action: 'user.imported',
      entityType: 'user',
      after: { rows: parsed.rows.length, created, updated },
    });
  }
  return { created, updated, issues, credentials };
}
