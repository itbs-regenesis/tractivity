import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createScratchDatabase, type ScratchDatabase } from './scratch-migration';

/**
 * Revision 11 (D180): on a database that already holds sales, the new unit price of a sale line is
 * added empty, so every existing sale is still valued at the list price.
 */
let scratch: ScratchDatabase;
const ID = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`;

beforeAll(async () => {
  scratch = await createScratchDatabase('unitprice', '0012_revision_10_events_nominal');
});
afterAll(async () => {
  await scratch.dispose();
});

describe('migration 0013 unit price of a sale line', () => {
  it('adds an empty column, keeps every sale line and refuses a negative price', async () => {
    const { sql } = scratch;
    await sql`insert into regions (id, name) values (${ID(1)}, 'Satu')`;
    await sql`insert into outlets (id, region_id, name, guardian_name, city) values (${ID(2)}, ${ID(1)}, 'Toko', 'GUARD TOKO', 'Kota')`;
    await sql`insert into users (id, username, full_name, role, password_hash)
      values (${ID(3)}, 'da.rev11', 'DA', 'BA', 'x')`;
    await sql`insert into products (id, range, name, guardian_name, channel)
      values (${ID(4)}, 'R', 'Satu', 'GUARD SATU', 'RETAIL')`;
    await sql`insert into shifts (id, ba_id, outlet_id, business_date, opened_at, status, client_uuid)
      values (${ID(5)}, ${ID(3)}, ${ID(2)}, '2026-12-01', now(), 'OPEN', ${ID(6)})`;
    await sql`insert into sales (id, client_uuid, shift_id, ba_id, outlet_id, business_date, server_time, occurred_at, created_by)
      values (${ID(7)}, ${ID(8)}, ${ID(5)}, ${ID(3)}, ${ID(2)}, '2026-12-01', now(), now(), ${ID(3)})`;
    await sql`insert into sale_items (id, sale_id, product_id, qty) values (${ID(9)}, ${ID(7)}, ${ID(4)}, 2)`;

    await scratch.migrateToLatest();

    expect(await sql`select qty, unit_price_idr from sale_items`).toEqual([
      { qty: 2, unit_price_idr: null },
    ]);
    await expect(
      sql`insert into sale_items (id, sale_id, product_id, qty, unit_price_idr)
        values (${ID(10)}, ${ID(7)}, ${ID(4)}, 1, -1)`,
    ).rejects.toThrow(/sale_items_unit_price_chk/);
  });
});
