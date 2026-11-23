import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import postgres from 'postgres';
import { inject } from 'vitest';
import { MIGRATIONS_FOLDER, runMigrations } from '../../src/server/db/migrate';

type Journal = { entries: Array<{ idx: number; tag: string }> } & Record<string, unknown>;

/**
 * A throwaway database on the test container that is migrated only up to a given migration, so a
 * test can insert rows under the OLD schema and then apply the newer migrations on top of them,
 * exactly what an update does on a server that already holds production data.
 */
export type ScratchDatabase = {
  /** The schema owner, connected to the scratch database. */
  sql: ReturnType<typeof postgres>;
  /** The connection URL of the schema owner, for tests that need a Drizzle client of their own. */
  url: string;
  /** Applies every migration that has not been applied yet. */
  migrateToLatest: () => Promise<void>;
  dispose: () => Promise<void>;
};

function withDatabase(url: string, database: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

/** @param upToTag the last migration to apply first, for example "0007_notifications" */
export async function createScratchDatabase(
  name: string,
  upToTag: string,
): Promise<ScratchDatabase> {
  const urls = inject('dbUrls');
  const database = `scratch_${name}_${Date.now().toString(36)}`;
  const admin = postgres(urls.admin, { max: 1, onnotice: () => {} });
  await admin.unsafe(`CREATE DATABASE ${database} OWNER tractivity_migrator`);
  await admin.unsafe(`REVOKE ALL ON DATABASE ${database} FROM PUBLIC`);
  await admin.unsafe(`GRANT CONNECT ON DATABASE ${database} TO tractivity_app`);
  await admin.end({ timeout: 5 });

  const inside = postgres(withDatabase(urls.admin, database), { max: 1, onnotice: () => {} });
  try {
    await inside.unsafe(readFileSync('docker/db/init/schema-bootstrap.psql', 'utf8'));
  } finally {
    await inside.end({ timeout: 5 });
  }

  const migratorUrl = withDatabase(urls.migrator, database);
  const partial = mkdtempSync(path.join(tmpdir(), 'tractivity-mig-'));
  cpSync(MIGRATIONS_FOLDER, partial, { recursive: true });
  const journalFile = path.join(partial, 'meta', '_journal.json');
  const journal = JSON.parse(readFileSync(journalFile, 'utf8')) as Journal;
  const last = journal.entries.find((e) => e.tag === upToTag);
  if (!last) throw new Error(`unknown migration ${upToTag}`);
  journal.entries = journal.entries.filter((e) => e.idx <= last.idx);
  writeFileSync(journalFile, JSON.stringify(journal));
  await runMigrations(migratorUrl, partial);
  rmSync(partial, { recursive: true, force: true });

  const sql = postgres(migratorUrl, { max: 2, onnotice: () => {} });
  return {
    sql,
    url: migratorUrl,
    migrateToLatest: () => runMigrations(migratorUrl),
    dispose: async () => {
      await sql.end({ timeout: 5 });
      const cleanup = postgres(urls.admin, { max: 1, onnotice: () => {} });
      await cleanup.unsafe(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
      await cleanup.end({ timeout: 5 });
    },
  };
}
