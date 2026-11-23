import { eq } from 'drizzle-orm';
import type { UserRole } from '@/domain/enums';
import { AppError } from '@/domain/errors';
import {
  type EffectiveSettings,
  effectiveSettings,
  SETTING_KEYS,
  type SettingKey,
  SUPERADMIN_ONLY_SETTINGS,
  settingProblem,
  thresholdsProblem,
} from '@/domain/settings';
import { type RequestContext, writeAudit } from '../audit/audit';
import { resetSessionPolicyCache } from '../auth/sessions';
import type { Db, Tx } from '../db/client';
import { appSettings } from '../db/schema';

/** The effective operator settings: stored values over the documented defaults. */
export async function getSettings(db: Db | Tx): Promise<EffectiveSettings> {
  const rows = await db
    .select({ key: appSettings.key, value: appSettings.value })
    .from(appSettings);
  return effectiveSettings(Object.fromEntries(rows.map((r) => [r.key, r.value])));
}

/** Changes settings (Manager only, enforced at the route). Every changed key is audited. */
export async function updateSettings(
  db: Db,
  context: RequestContext,
  patch: Partial<Record<SettingKey, number | string>>,
  actorRole: UserRole,
): Promise<EffectiveSettings> {
  const unknown = Object.keys(patch).filter((key) => !(SETTING_KEYS as string[]).includes(key));
  if (unknown.length > 0) {
    throw new AppError('VALIDATION_FAILED', {
      fields: unknown.map((path) => ({ path, message: 'unknown_field' })),
    });
  }
  const entries = Object.entries(patch) as Array<[SettingKey, number | string]>;
  for (const [key, value] of entries) {
    const problem = settingProblem(key, value);
    if (problem)
      throw new AppError('VALIDATION_FAILED', { fields: [{ path: key, message: problem }] });
  }
  return db.transaction(async (tx) => {
    const before = await getSettings(tx);
    // how long anyone stays signed in is the Superadmin's decision alone: a Manager may send the
    // whole form, but changing one of these values is refused
    const restrictedChange = entries.some(
      ([key, value]) => SUPERADMIN_ONLY_SETTINGS.includes(key) && before[key] !== value,
    );
    if (restrictedChange && actorRole !== 'SUPERADMIN') throw new AppError('FORBIDDEN');
    const after = { ...before, ...Object.fromEntries(entries) } as EffectiveSettings;
    const crossed = thresholdsProblem(after);
    if (crossed) {
      throw new AppError('VALIDATION_FAILED', {
        fields: [{ path: 'status_red_below', message: crossed }],
      });
    }
    for (const [key, value] of entries) {
      if (before[key] === value) continue;
      await tx
        .insert(appSettings)
        .values({ key, value, updatedBy: context.actorUserId })
        .onConflictDoUpdate({
          target: appSettings.key,
          set: { value, updatedBy: context.actorUserId, updatedAt: new Date() },
        });
      await writeAudit(tx, context, {
        action: 'settings.changed',
        entityType: 'setting',
        entityId: key,
        before: { value: before[key] },
        after: { value },
      });
    }
    resetSessionPolicyCache();
    return after;
  });
}

export async function readSetting(db: Db | Tx, key: SettingKey): Promise<unknown> {
  const [row] = await db
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, key));
  return row?.value;
}
