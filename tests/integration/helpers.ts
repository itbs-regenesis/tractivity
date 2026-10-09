import { randomBytes } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, inject } from 'vitest';
import { createDb, type Db } from '../../src/server/db/client';
import { newId } from '../../src/server/db/ids';
import { outlets, products, users } from '../../src/server/db/schema';

export type Connections = {
  /** The application role: least privilege, exactly what the running app uses. Raw SQL. */
  appSql: ReturnType<typeof postgres>;
  /** Drizzle on its own client, as the app uses it. */
  appDb: Db;
  /** The schema owner: can do what the app role cannot. Use only to prove restrictions. Raw SQL. */
  migratorSql: ReturnType<typeof postgres>;
  migratorDb: Db;
};

/**
 * Opens connections for one test file and closes them afterwards.
 *
 * Raw SQL and Drizzle get SEPARATE postgres.js clients on purpose: Drizzle replaces the client's
 * date and JSON serializers with pass-through functions (it maps values itself), so raw queries
 * on a Drizzle client cannot take Date or object parameters.
 */
export function openConnections(): Connections {
  const urls = inject('dbUrls');
  const options = { onnotice: () => {} };
  const appSql = postgres(urls.app, { ...options, max: 12 });
  const appDrizzle = postgres(urls.app, { ...options, max: 30 }); // concurrency tests need many at once
  const migratorSql = postgres(urls.migrator, { ...options, max: 3 });
  const migratorDrizzle = postgres(urls.migrator, { ...options, max: 3 });
  afterAll(async () => {
    await Promise.all(
      [appSql, appDrizzle, migratorSql, migratorDrizzle].map((client) =>
        client.end({ timeout: 5 }),
      ),
    );
  });
  return {
    appSql,
    appDb: createDb(appDrizzle),
    migratorSql,
    migratorDb: createDb(migratorDrizzle),
  };
}

const suffix = () => randomBytes(4).toString('hex');

export async function createUser(db: Db, role: 'sales' | 'spv' = 'sales'): Promise<string> {
  const id = newId();
  await db.insert(users).values({
    id,
    username: `u${suffix()}${suffix()}`,
    fullName: 'Pengguna Uji',
    role,
    passwordHash: 'not-a-real-hash',
  });
  return id;
}

export async function createOutlet(db: Db): Promise<{ id: string; code: string }> {
  const id = newId();
  const code = `T${suffix().toUpperCase()}`;
  await db.insert(outlets).values({ id, code, name: `Outlet ${code}`, city: 'Jakarta' });
  return { id, code };
}

export async function createProduct(db: Db, basePrice = 100_000): Promise<string> {
  const id = newId();
  await db.insert(products).values({
    id,
    skuCode: `SKU-${suffix().toUpperCase()}`,
    name: 'Produk Uji',
    category: 'uji',
    basePrice,
  });
  return id;
}

/** Postgres error fields live on the cause when the query ran through Drizzle. */
export function pgError(error: unknown): { code?: string; message: string; constraint?: string } {
  const e = error as { code?: string; message?: string; constraint_name?: string; cause?: unknown };
  const source = (e.cause as typeof e | undefined) ?? e;
  const result: { code?: string; message: string; constraint?: string } = {
    message: source.message ?? String(error),
  };
  if (source.code !== undefined) result.code = source.code;
  if (source.constraint_name !== undefined) result.constraint = source.constraint_name;
  return result;
}

/** Runs a statement that must fail and returns the Postgres error. */
export async function expectDbError(run: () => PromiseLike<unknown>) {
  try {
    await run();
  } catch (error) {
    return pgError(error);
  }
  throw new Error('expected the database to reject the statement, but it succeeded');
}
