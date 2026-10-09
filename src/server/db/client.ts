import postgres from 'postgres';
import { getConfig } from '../config';

type Sql = ReturnType<typeof postgres>;

// Kept on globalThis so dev hot reload does not leak a new pool on every edit.
const holder = globalThis as unknown as { __uriageSql?: Sql };

/** Shared connection pool for the application role. */
export function getSql(): Sql {
  holder.__uriageSql ??= postgres(getConfig().DATABASE_URL, {
    max: 10,
    idle_timeout: 30,
    connect_timeout: 5,
  });
  return holder.__uriageSql;
}

/** True when the database answers a trivial query within the timeout. Never throws. */
export async function pingDb(timeoutMs = 2000): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('db ping timeout')), timeoutMs);
    });
    await Promise.race([getSql()`select 1`, timeout]);
    return true;
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
