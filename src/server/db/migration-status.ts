import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Sql } from './client';
import { MIGRATIONS_FOLDER } from './migrate';

export type MigrationStatus =
  /** The database has exactly the migrations this build ships. */
  | 'current'
  /** Migrations are missing (or the migration table does not exist yet). Run db:migrate. */
  | 'pending'
  /** The database has migrations this build does not know: it was deployed from newer code. */
  | 'ahead'
  /** Could not tell (journal unreadable or an unexpected database error). */
  | 'unknown';

export type MigrationState = { count: number; latest: number };

/** Pure comparison of what the build ships with what the database has applied. */
export function compareMigrationState(
  expected: MigrationState,
  applied: MigrationState | null,
): MigrationStatus {
  if (applied === null || applied.count === 0) return expected.count === 0 ? 'current' : 'pending';
  if (applied.count === expected.count && applied.latest === expected.latest) return 'current';
  if (applied.latest > expected.latest || applied.count > expected.count) return 'ahead';
  return 'pending';
}

/** Reads drizzle/meta/_journal.json: the migrations this build was compiled with. */
export async function readExpectedMigrations(
  folder: string = MIGRATIONS_FOLDER,
): Promise<MigrationState> {
  const journalPath = path.join(process.cwd(), folder, 'meta', '_journal.json');
  const journal = JSON.parse(await readFile(journalPath, 'utf8')) as {
    entries: Array<{ when: number }>;
  };
  const latest = journal.entries.reduce((max, entry) => Math.max(max, entry.when), 0);
  return { count: journal.entries.length, latest };
}

export async function readAppliedMigrations(sql: Sql): Promise<MigrationState | null> {
  try {
    const [row] = await sql<{ count: number; latest: string | null }[]>`
      select count(*)::int as count, max(created_at)::text as latest
      from drizzle.__drizzle_migrations`;
    return { count: row?.count ?? 0, latest: Number(row?.latest ?? 0) };
  } catch (error) {
    const code = (error as { code?: string }).code;
    // 3F000: schema "drizzle" does not exist, 42P01: table missing. Nothing applied yet.
    if (code === '3F000' || code === '42P01') return null;
    throw error;
  }
}

export async function migrationStatus(sql: Sql): Promise<MigrationStatus> {
  try {
    return compareMigrationState(await readExpectedMigrations(), await readAppliedMigrations(sql));
  } catch {
    return 'unknown';
  }
}
