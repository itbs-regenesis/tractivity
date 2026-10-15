import { and, desc, eq, gte, lt, or, type SQL } from 'drizzle-orm';
import { addDays, type BusinessDate, startOfBusinessDate } from '@/domain/dates';
import type { AuditRowDto, SettingsDto } from '@/lib/api-schemas-admin';
import { type RequestContext, writeAudit } from '../audit/audit';
import type { Db } from '../db/client';
import { appSettings, auditLog, users } from '../db/schema';
import { decodeCursor, encodeCursor } from '../http/cursor';

export async function listAudit(
  db: Db,
  options: {
    limit: number;
    cursor?: string | undefined;
    action?: string | undefined;
    entityType?: string | undefined;
    actorId?: string | undefined;
    from?: string | undefined;
    to?: string | undefined;
  },
): Promise<{ items: AuditRowDto[]; nextCursor: string | null }> {
  const conditions: SQL[] = [];
  if (options.action) conditions.push(eq(auditLog.action, options.action));
  if (options.entityType) conditions.push(eq(auditLog.entityType, options.entityType));
  if (options.actorId) conditions.push(eq(auditLog.actorUserId, options.actorId));
  if (options.from) {
    conditions.push(gte(auditLog.at, startOfBusinessDate(options.from as BusinessDate)));
  }
  if (options.to) {
    conditions.push(lt(auditLog.at, startOfBusinessDate(addDays(options.to as BusinessDate, 1))));
  }
  if (options.cursor) {
    const [at, id] = decodeCursor(options.cursor, 2) as [string, string];
    const before = or(
      lt(auditLog.at, new Date(at)),
      and(eq(auditLog.at, new Date(at)), lt(auditLog.id, id)),
    );
    if (before) conditions.push(before);
  }
  const rows = await db
    .select({ row: auditLog, actorName: users.fullName })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.actorUserId))
    .where(and(...conditions))
    .orderBy(desc(auditLog.at), desc(auditLog.id))
    .limit(options.limit + 1);
  const hasMore = rows.length > options.limit;
  const page = hasMore ? rows.slice(0, options.limit) : rows;
  const last = page[page.length - 1];
  return {
    items: page.map(({ row, actorName }) => ({
      id: row.id,
      at: row.at.toISOString(),
      actorName,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      before: row.before,
      after: row.after,
      ip: row.ip,
      requestId: row.requestId,
    })),
    nextCursor: hasMore && last ? encodeCursor([last.row.at.toISOString(), last.row.id]) : null,
  };
}

const KEYS = {
  voidWindowMinutes: 'void_window_minutes',
  lowStockThreshold: 'low_stock_threshold',
  coverDaysThreshold: 'cover_days_threshold',
  defaultOpeningQty: 'default_opening_qty',
  idleHoursThreshold: 'idle_hours_threshold',
  businessName: 'business_name',
  isDemoData: 'is_demo_data',
} as const;

const DEFAULTS: SettingsDto = {
  voidWindowMinutes: 30,
  lowStockThreshold: 2,
  coverDaysThreshold: 3,
  defaultOpeningQty: 6,
  idleHoursThreshold: 4,
  businessName: 'Uriage Sales',
  isDemoData: false,
};

export async function readSettings(db: Db): Promise<SettingsDto> {
  const rows = await db.select().from(appSettings);
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  const out: Record<string, unknown> = {};
  for (const [name, key] of Object.entries(KEYS)) {
    const value = byKey.get(key);
    const fallback = DEFAULTS[name as keyof SettingsDto];
    out[name] = typeof value === typeof fallback ? value : fallback;
  }
  return out as SettingsDto;
}

export async function updateSettings(
  db: Db,
  context: RequestContext,
  userId: string,
  patch: { [K in keyof SettingsDto]?: SettingsDto[K] | undefined },
): Promise<SettingsDto> {
  return db.transaction(async (tx) => {
    const before = await readSettings(tx as unknown as Db);
    for (const [name, value] of Object.entries(patch)) {
      const key = KEYS[name as keyof typeof KEYS];
      if (!key || value === undefined) continue;
      await tx
        .insert(appSettings)
        .values({ key, value, updatedBy: userId })
        .onConflictDoUpdate({
          target: appSettings.key,
          set: { value, updatedBy: userId, updatedAt: new Date() },
        });
    }
    const after = await readSettings(tx as unknown as Db);
    await writeAudit(tx, context, {
      action: 'settings.update',
      entityType: 'settings',
      entityId: null,
      before,
      after,
    });
    return after;
  });
}
