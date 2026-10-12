import { eq } from 'drizzle-orm';
import type { Db, Tx } from '../db/client';
import { appSettings } from '../db/schema';

/** An integer operator setting (migration 0004 inserts the defaults); falls back if missing or odd. */
export async function getIntSetting(db: Db | Tx, key: string, fallback: number): Promise<number> {
  const [row] = await db
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, key));
  return typeof row?.value === 'number' && Number.isSafeInteger(row.value) ? row.value : fallback;
}
