import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createScratchDatabase, type ScratchDatabase } from './scratch-migration';

/**
 * Revision 8, R1: the naming layer migration must be safe on a database that already holds
 * production rows. The test builds the schema as it was before (migration 0007), inserts a store
 * and a product, applies the rest and checks that nothing was lost.
 */
let scratch: ScratchDatabase;

beforeAll(async () => {
  scratch = await createScratchDatabase('naming', '0007_notifications');
});
afterAll(async () => {
  await scratch.dispose();
});

describe('migration 0008 naming layer', () => {
  it('backfills guardian_name from the existing name and keeps every row', async () => {
    const { sql } = scratch;
    await sql`insert into regions (id, name) values ('00000000-0000-7000-8000-000000000001', 'JAKARTA')`;
    await sql`insert into outlets (id, region_id, name, city) values
      ('00000000-0000-7000-8000-000000000011', '00000000-0000-7000-8000-000000000001', 'GUARD MALL CENTRAL PARK', 'JAKARTA')`;
    await sql`insert into products (id, range, name, channel) values
      ('00000000-0000-7000-8000-000000000021', 'AGE', 'AGE ABSOLU SERUM B', 'RETAIL')`;

    await scratch.migrateToLatest();

    const [outlet] = await sql`select name, guardian_name from outlets`;
    expect(outlet).toEqual({
      name: 'GUARD MALL CENTRAL PARK',
      guardian_name: 'GUARD MALL CENTRAL PARK',
    });
    const [product] = await sql`select name, guardian_name from products`;
    expect(product).toEqual({ name: 'AGE ABSOLU SERUM B', guardian_name: 'AGE ABSOLU SERUM B' });
  });

  it('enforces not null and a case insensitive unique guardian name afterwards', async () => {
    const { sql } = scratch;
    await expect(
      sql`insert into outlets (id, region_id, name, city) values
        ('00000000-0000-7000-8000-000000000012', '00000000-0000-7000-8000-000000000001', 'x', 'JAKARTA')`,
    ).rejects.toThrow(/guardian_name/);
    await expect(
      sql`insert into outlets (id, region_id, name, guardian_name, city) values
        ('00000000-0000-7000-8000-000000000013', '00000000-0000-7000-8000-000000000001', 'Central Park', 'guard mall central park', 'JAKARTA')`,
    ).rejects.toThrow(/outlets_guardian_name_key/);
    // our name may differ from the Guardian name, and the two are independent keys
    await sql`insert into outlets (id, region_id, name, guardian_name, city) values
      ('00000000-0000-7000-8000-000000000014', '00000000-0000-7000-8000-000000000001', 'Central Park', 'GUARD SOMETHING ELSE', 'JAKARTA')`;
  });

  it('is safe to run the statements again (idempotent)', async () => {
    const { sql } = scratch;
    const file = readFileSync('drizzle/0008_revision_8_naming_layer.sql', 'utf8');
    const before = await sql`select id, name, guardian_name from outlets order by id`;
    for (const statement of file.split('--> statement-breakpoint')) {
      const text = statement
        .split(/\r?\n/)
        .filter((line) => !line.startsWith('--'))
        .join(' ')
        .trim();
      if (text) await sql.unsafe(text);
    }
    const after = await sql`select id, name, guardian_name from outlets order by id`;
    expect(after).toEqual(before);
  });
});
