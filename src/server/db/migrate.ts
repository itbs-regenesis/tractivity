import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { createDb } from './client';

export const MIGRATIONS_FOLDER = 'drizzle';

/**
 * Applies pending migrations. Must connect as the migrator role (it owns the schema); the
 * application role has no DDL privilege. Safe to run repeatedly: applied migrations are skipped.
 */
export async function runMigrations(
  migratorUrl: string,
  folder: string = MIGRATIONS_FOLDER,
): Promise<void> {
  const sql = postgres(migratorUrl, { max: 1, onnotice: () => {} });
  try {
    await migrate(createDb(sql), { migrationsFolder: folder });
  } finally {
    await sql.end({ timeout: 5 });
  }
}
