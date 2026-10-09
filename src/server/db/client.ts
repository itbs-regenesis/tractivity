import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { getConfig } from '../config';
import * as schema from './schema';

export type Sql = ReturnType<typeof postgres>;

/**
 * Drizzle over a postgres.js client. Column names are snake_case, as in drizzle.config.ts.
 *
 * Careful: Drizzle replaces this client's date, timestamp and JSON serializers with pass-through
 * functions because it maps those values itself. Raw queries on the same client therefore cannot
 * take Date or object parameters: pass them as ISO or JSON text with an explicit cast, or use a
 * separate client for raw SQL (the tests do).
 */
export function createDb(sql: Sql) {
  return drizzle(sql, { schema, casing: 'snake_case' });
}

export type Db = ReturnType<typeof createDb>;
/** A database transaction. Services that must be atomic take this, not Db. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

// Kept on globalThis so dev hot reload does not leak a new pool on every edit.
const holder = globalThis as unknown as { __uriageSql?: Sql; __uriageDb?: Db };

/** Shared connection pool for the application role. */
export function getSql(): Sql {
  holder.__uriageSql ??= postgres(getConfig().DATABASE_URL, {
    max: 10,
    idle_timeout: 30,
    connect_timeout: 5,
  });
  return holder.__uriageSql;
}

export function getDb(): Db {
  holder.__uriageDb ??= createDb(getSql());
  return holder.__uriageDb;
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
