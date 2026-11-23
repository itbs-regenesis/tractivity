import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createScratchDatabase, type ScratchDatabase } from './scratch-migration';

/**
 * Revision 8, R6: the table of manual classes appears, the variables read from the store master
 * data are added to a database that already has its own variables, and nothing that exists is lost.
 */
let scratch: ScratchDatabase;
const ID = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`;

beforeAll(async () => {
  scratch = await createScratchDatabase('classification', '0009_revision_8_passkeys_username');
});
afterAll(async () => {
  await scratch.dispose();
});

describe('migration 0010 classification', () => {
  it('adds the master data variables, keeps what exists and switches off an unused hand typed location', async () => {
    const { sql } = scratch;
    await sql`insert into users (id, username, full_name, role, password_hash) values
      (${ID(1)}, 'dominico.adityo', 'Dominico Adityo', 'MANAGER', 'x')`;
    await sql`insert into regions (id, name) values (${ID(2)}, 'Jakarta')`;
    await sql`insert into outlets (id, region_id, name, guardian_name, city)
      values (${ID(3)}, ${ID(2)}, 'Guardian Plaza A', 'Guardian Plaza A', 'Jakarta')`;
    await sql`insert into store_variables (id, key, label, kind, source, sort_order) values
      (${ID(10)}, 'lokasi', 'Lokasi atau mal', 'TEXT', 'MANUAL', 10),
      (${ID(11)}, 'jenis_mall', 'Jenis mall', 'TEXT', 'MANUAL', 20)`;
    await sql`insert into store_variables (id, key, label, kind, source, sort_order) values
      (${ID(12)}, 'traffic_pengunjung_rata', 'Pengunjung per hari (Data Traffic BA)', 'NUMBER', 'TRAFFIC_VISITORS_AVG', 30)`;
    // someone typed a value into the second variable
    await sql`insert into store_variable_values (id, outlet_id, variable_id, value, set_by)
      values (${ID(20)}, ${ID(3)}, ${ID(11)}, '"Premium"'::jsonb, ${ID(1)})`;

    await scratch.migrateToLatest();

    const rows =
      await sql`select key, source, is_active, label, source_config from store_variables order by sort_order`;
    const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
    // the four read only variables exist
    for (const key of ['toko_nama', 'toko_nama_guardian', 'toko_kota', 'toko_wilayah']) {
      expect(byKey[key]?.source).toBe('OUTLET_ATTRIBUTE');
      expect(byKey[key]?.is_active).toBe(true);
    }
    expect(byKey.toko_kota?.source_config).toEqual({ attribute: 'city' });
    // what was there stays; the unused hand typed location is switched off, not deleted
    expect(byKey.lokasi?.is_active).toBe(false);
    expect(byKey.jenis_mall?.is_active).toBe(true);
    expect(byKey.traffic_pengunjung_rata?.label).toBe('Pengunjung per hari (Data Traffic DA)');
    expect((await sql`select count(*)::int as n from store_variable_values`)[0]?.n).toBe(1);
  });

  it('is safe to run again and keeps a typed location active', async () => {
    const { sql } = scratch;
    // simulate a second install that did type into the location variable
    await sql`update store_variables set is_active = true where key = 'lokasi'`;
    await sql`insert into store_variable_values (id, outlet_id, variable_id, value, set_by)
      values (${ID(21)}, ${ID(3)}, ${ID(10)}, '"Mall Ciputra"'::jsonb, ${ID(1)})`;
    const migration = (await import('node:fs')).readFileSync(
      'drizzle/0010_revision_8_classification.sql',
      'utf8',
    );
    // the data statements only (the table already exists)
    const data = migration.slice(migration.indexOf('INSERT INTO "store_variables"'));
    for (const statement of data.split('--> statement-breakpoint')) {
      await sql.unsafe(statement);
    }
    expect(
      (await sql`select count(*)::int as n from store_variables where key = 'toko_nama'`)[0]?.n,
    ).toBe(1);
    expect(
      (await sql`select is_active from store_variables where key = 'lokasi'`)[0]?.is_active,
    ).toBe(true);
  });

  it('creates the manual class table with one open row per store and a closed history', async () => {
    const { sql } = scratch;
    await sql`insert into store_classes (id, code, label, rank, is_default, is_active) values (${ID(30)}, 'S', 'S', 4, false, true), (${ID(31)}, 'A', 'A', 3, false, true)`;
    await sql`insert into store_class_overrides (id, outlet_id, class_id, set_by) values (${ID(40)}, ${ID(3)}, ${ID(30)}, ${ID(1)})`;
    await expect(
      sql`insert into store_class_overrides (id, outlet_id, class_id, set_by) values (${ID(41)}, ${ID(3)}, ${ID(31)}, ${ID(1)})`,
    ).rejects.toThrow(/store_class_overrides_open_key/);
    await sql`update store_class_overrides set cleared_at = now(), cleared_by = ${ID(1)} where id = ${ID(40)}`;
    await sql`insert into store_class_overrides (id, outlet_id, class_id, set_by) values (${ID(41)}, ${ID(3)}, ${ID(31)}, ${ID(1)})`;
    expect((await sql`select count(*)::int as n from store_class_overrides`)[0]?.n).toBe(2);
  });
});
