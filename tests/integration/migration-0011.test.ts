import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createScratchDatabase, type ScratchDatabase } from './scratch-migration';

/**
 * Revision 9 (D167): the table of the stores a DA works at appears, empty, on a database that already
 * holds DA with a main region and their work days. Nothing that exists changes.
 */
let scratch: ScratchDatabase;
const ID = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`;

beforeAll(async () => {
  scratch = await createScratchDatabase('baoutlets', '0010_revision_8_classification');
});
afterAll(async () => {
  await scratch.dispose();
});

describe('migration 0011 ba_outlets', () => {
  it('keeps every DA, region and work day, and adds an empty assignment table with one row per pair', async () => {
    const { sql } = scratch;
    await sql`insert into users (id, username, full_name, role, password_hash) values
      (${ID(1)}, 'bobi.sakadewo', 'Bobi Sakadewo', 'BA', 'x')`;
    await sql`insert into regions (id, name) values (${ID(2)}, 'JAKARTA SELATAN'), (${ID(3)}, 'TANGERANG')`;
    await sql`insert into outlets (id, region_id, name, guardian_name, city) values
      (${ID(4)}, ${ID(2)}, 'Pondok Indah Mall 3', 'GUARD PONDOK INDAH MALL 3', 'Jakarta'),
      (${ID(5)}, ${ID(3)}, 'Summarecon Dua', 'GUARD SUMMARECON DUA', 'Tangerang')`;
    await sql`insert into ba_regions (ba_id, region_id) values (${ID(1)}, ${ID(2)})`;

    await scratch.migrateToLatest();

    expect((await sql`select count(*)::int as n from ba_regions`)[0]?.n).toBe(1);
    expect((await sql`select count(*)::int as n from ba_outlets`)[0]?.n).toBe(0);
    await sql`insert into ba_outlets (ba_id, outlet_id) values (${ID(1)}, ${ID(4)}), (${ID(1)}, ${ID(5)})`;
    await expect(
      sql`insert into ba_outlets (ba_id, outlet_id) values (${ID(1)}, ${ID(4)})`,
    ).rejects.toThrow(/ba_outlets_pair_key/);
    await expect(
      sql`insert into ba_outlets (ba_id, outlet_id) values (${ID(1)}, ${ID(9)})`,
    ).rejects.toThrow(/ba_outlets_outlet_id_outlets_id_fk/);
  });
});
