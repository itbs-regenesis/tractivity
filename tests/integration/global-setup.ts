import { PostgreSqlContainer } from '@testcontainers/postgresql';
import postgres from 'postgres';
import type { TestProject } from 'vitest/node';
import { runMigrations } from '../../src/server/db/migrate';

export type DbUrls = {
  /** Least privilege application role: what the running app uses. */
  app: string;
  /** Owns the schema: what migrations use. */
  migrator: string;
  /** Superuser, only for creating scratch databases in tests. */
  admin: string;
  host: string;
  port: number;
};

declare module 'vitest' {
  export interface ProvidedContext {
    dbUrls: DbUrls;
  }
}

const APP_DB = 'tractivity_test';
const PASSWORDS = { admin: 'admin_test', app: 'app_test', migrator: 'migrator_test' };

async function waitUntilConnectable(url: string): Promise<void> {
  const deadline = Date.now() + 60_000;
  let lastError: unknown;
  while (Date.now() < deadline) {
    const sql = postgres(url, { max: 1, connect_timeout: 3, onnotice: () => {} });
    try {
      await sql`select 1`;
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 500));
    } finally {
      await sql.end({ timeout: 1 }).catch(() => undefined);
    }
  }
  throw new Error(`database never became connectable: ${String(lastError)}`);
}

/**
 * One real PostgreSQL 18 for the whole integration run. It is bootstrapped with the exact same
 * scripts as the development and production database (roles, schema grants), then migrated as
 * the migrator role, so the tests run against the real privilege model.
 */
export default async function setup(project: TestProject) {
  const container = await new PostgreSqlContainer('postgres:18')
    .withUsername('postgres')
    .withPassword(PASSWORDS.admin)
    .withDatabase('postgres')
    .withEnvironment({
      APP_DB_NAME: APP_DB,
      APP_DB_PASSWORD: PASSWORDS.app,
      MIGRATOR_DB_PASSWORD: PASSWORDS.migrator,
    })
    .withCopyFilesToContainer([
      {
        source: 'docker/db/init/01-roles.sh',
        target: '/docker-entrypoint-initdb.d/01-roles.sh',
        mode: 0o755,
      },
      {
        source: 'docker/db/init/schema-bootstrap.psql',
        target: '/docker-entrypoint-initdb.d/schema-bootstrap.psql',
        mode: 0o644,
      },
    ])
    .start();

  const host = container.getHost();
  const port = container.getPort();
  const url = (user: string, password: string, db: string) =>
    `postgres://${user}:${password}@${host}:${port}/${db}`;

  const urls: DbUrls = {
    app: url('tractivity_app', PASSWORDS.app, APP_DB),
    migrator: url('tractivity_migrator', PASSWORDS.migrator, APP_DB),
    admin: url('postgres', PASSWORDS.admin, 'postgres'),
    host,
    port,
  };

  await waitUntilConnectable(urls.migrator);
  await runMigrations(urls.migrator);
  project.provide('dbUrls', urls);

  return async () => {
    await container.stop();
  };
}
