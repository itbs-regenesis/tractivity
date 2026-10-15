import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import postgres from 'postgres';
import { describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../../src/server/db/migrate';
import { migrationStatus, readExpectedMigrations } from '../../src/server/db/migration-status';
import { expectDbError, openConnections } from './helpers';

const { appSql, migratorSql } = openConnections();

describe('migrations on an empty database', () => {
  it('created every table of the data model', async () => {
    const rows = await appSql<{ table_name: string }[]>`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE' order by 1`;
    expect(rows.map((r) => r.table_name)).toEqual([
      'app_settings',
      'audit_log',
      'login_attempts',
      'notifications',
      'order_promotions',
      'outlet_prices',
      'outlet_sessions',
      'outlets',
      'products',
      'promotion_outlets',
      'promotion_products',
      'promotions',
      'push_subscriptions',
      'receipt_counters',
      'sales_daily_lines',
      'sales_daily_orders',
      'sales_order_lines',
      'sales_orders',
      'sales_target_items',
      'sales_targets',
      'sessions',
      'stock_balances',
      'stock_movements',
      'stock_opening_counts',
      'stock_request_items',
      'stock_requests',
      'users',
    ]);
  });

  it('reports the schema as current to the application role', async () => {
    expect(await migrationStatus(appSql)).toBe('current');
  });

  it('is idempotent: running the migrations again changes nothing', async () => {
    const before = await migratorSql`select count(*)::int as n from drizzle.__drizzle_migrations`;
    await runMigrations(inject('dbUrls').migrator);
    await runMigrations(inject('dbUrls').migrator);
    const after = await migratorSql`select count(*)::int as n from drizzle.__drizzle_migrations`;
    expect(after[0]?.n).toBe(before[0]?.n);
  });

  it('ships the documented default settings', async () => {
    const rows = await appSql<{ key: string; value: unknown }[]>`
      select key, value from app_settings order by key`;
    expect(Object.fromEntries(rows.map((r) => [r.key, r.value]))).toEqual({
      business_name: 'Uriage Sales',
      cover_days_threshold: 3,
      default_opening_qty: 6,
      idle_hours_threshold: 4,
      is_demo_data: false,
      low_stock_threshold: 2,
      void_window_minutes: 30,
    });
  });

  it('documents the model inside the database', async () => {
    const [row] = await appSql<{ comment: string }[]>`
      select obj_description('stock_movements'::regclass) as comment`;
    expect(row?.comment).toMatch(/append only/i);
  });
});

describe('migrations from the previous schema', () => {
  it('upgrade a database that is a few migrations behind, then report current', async () => {
    const urls = inject('dbUrls');
    const scratch = `scratch_${Date.now()}`;
    const admin = postgres(urls.admin, { max: 1, onnotice: () => {} });
    await admin.unsafe(`create database ${scratch} owner uriage_migrator`);
    await admin.end({ timeout: 5 });

    const scratchUrl = urls.migrator.replace(/\/uriage_test$/, `/${scratch}`);
    const tempDir = await mkdtemp(path.join(tmpdir(), 'migrations-'));
    try {
      // 1. an older build: only the first two migrations exist
      await cp('drizzle', tempDir, { recursive: true });
      const journalPath = path.join(tempDir, 'meta', '_journal.json');
      const full = JSON.parse(await readFile(journalPath, 'utf8')) as { entries: unknown[] };
      await writeFile(journalPath, JSON.stringify({ ...full, entries: full.entries.slice(0, 2) }));

      // schema level grants, as the container applies on first start
      const bootstrap = await readFile('docker/db/init/schema-bootstrap.psql', 'utf8');
      const owner = postgres(scratchUrl, { max: 1, onnotice: () => {} });
      await owner.unsafe(bootstrap);
      // first deploy: no migration table exists yet, which must read as pending, not as an error
      expect(await migrationStatus(owner)).toBe('pending');
      await owner.end({ timeout: 5 });

      await runMigrations(scratchUrl, tempDir);
      const old = postgres(scratchUrl, { max: 1, onnotice: () => {} });
      const [early] = await old`select count(*)::int as n from drizzle.__drizzle_migrations`;
      expect(early?.n).toBe(2);
      // a deploy that forgot to migrate must not look ready
      expect(await migrationStatus(old)).toBe('pending');

      // 2. the new build deploys: the remaining migrations apply on top
      await runMigrations(scratchUrl);
      const [later] = await old`select count(*)::int as n from drizzle.__drizzle_migrations`;
      expect(later?.n).toBe((await readExpectedMigrations()).count);
      expect(await migrationStatus(old)).toBe('current');

      // and the upgraded schema has the late additions (triggers, settings)
      const [trigger] = await old`
        select count(*)::int as n from pg_trigger where tgname = 'stock_movements_append_only'`;
      expect(trigger?.n).toBe(1);
      const [settings] = await old`select count(*)::int as n from app_settings`;
      expect(settings?.n).toBe(7);
      await old.end({ timeout: 5 });
    } finally {
      const cleanup = postgres(urls.admin, { max: 1, onnotice: () => {} });
      await cleanup.unsafe(`drop database if exists ${scratch} with (force)`);
      await cleanup.end({ timeout: 5 });
    }
  });
});

describe('least privilege', () => {
  it('the application role cannot create, alter or drop anything', async () => {
    for (const statement of [
      'create table forbidden (id int)',
      'alter table products add column x int',
      'drop table products',
      'create extension if not exists pgcrypto',
      'create schema forbidden',
    ]) {
      const error = await expectDbError(() => appSql.unsafe(statement));
      expect(error.code, statement).toBe('42501'); // insufficient_privilege
    }
  });

  it('the application role cannot switch off a trigger or truncate any table', async () => {
    const disable = await expectDbError(() =>
      appSql.unsafe('alter table stock_movements disable trigger stock_movements_append_only'),
    );
    expect(disable.code).toBe('42501');

    const tables = await appSql<{ table_name: string }[]>`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'`;
    for (const { table_name } of tables) {
      const error = await expectDbError(() =>
        appSql.unsafe(`truncate table "${table_name}" cascade`),
      );
      expect(error.code, table_name).toBe('42501');
    }
  });

  it('the application role holds no truncate, references or trigger privilege anywhere', async () => {
    const rows = await migratorSql`
      select table_name, privilege_type from information_schema.role_table_grants
      where grantee = 'uriage_app' and privilege_type in ('TRUNCATE', 'REFERENCES', 'TRIGGER')`;
    expect(rows).toHaveLength(0);
  });

  it('the application role is not a superuser and cannot create roles or databases', async () => {
    const [role] = await appSql<
      { rolsuper: boolean; rolcreaterole: boolean; rolcreatedb: boolean }[]
    >`
      select rolsuper, rolcreaterole, rolcreatedb from pg_roles where rolname = current_user`;
    expect(role).toEqual({ rolsuper: false, rolcreaterole: false, rolcreatedb: false });
  });

  it('PUBLIC cannot connect to the application database or create in its schema', async () => {
    const [row] = await migratorSql<{ connect: boolean; create: boolean }[]>`
      select has_database_privilege('public', current_database(), 'CONNECT') as connect,
             has_schema_privilege('public', 'public', 'CREATE') as create`;
    expect(row).toEqual({ connect: false, create: false });
  });
});
