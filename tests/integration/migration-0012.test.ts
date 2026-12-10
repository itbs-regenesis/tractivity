import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createScratchDatabase, type ScratchDatabase } from './scratch-migration';

/**
 * Revision 10 (D172, D173): on a database that already holds products and KPIs, every priced product
 * gets a first price from 2000-01-01, the event tables appear empty, and the new metric is accepted.
 */
let scratch: ScratchDatabase;
const ID = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`;

beforeAll(async () => {
  scratch = await createScratchDatabase('events', '0011_revision_9_ba_outlets');
});
afterAll(async () => {
  await scratch.dispose();
});

describe('migration 0012 events and nominal value', () => {
  it('backfills prices, records later changes and accepts the rupiah metric', async () => {
    const { sql } = scratch;
    await sql`insert into products (id, range, name, guardian_name, channel, rrp_idr) values
      (${ID(1)}, 'R', 'Satu', 'GUARD SATU', 'RETAIL', 120000),
      (${ID(2)}, 'R', 'Dua', 'GUARD DUA', 'RETAIL', null)`;

    await scratch.migrateToLatest();

    expect(
      await sql`select product_id, price_idr::int as price, valid_from::text as since from product_prices`,
    ).toEqual([{ product_id: ID(1), price: 120000, since: '2000-01-01' }]);
    expect((await sql`select count(*)::int as n from promo_events`)[0]?.n).toBe(0);

    await sql`update products set rrp_idr = 130000 where id = ${ID(1)}`;
    await sql`update products set rrp_idr = 99000 where id = ${ID(2)}`;
    const rows =
      await sql`select product_id, price_idr::int as price, valid_from::text as since from product_prices order by product_id, valid_from`;
    // a first price counts from the beginning, a change from today
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ price: 120000, since: '2000-01-01' });
    expect(rows[1]).toMatchObject({ price: 130000 });
    expect(rows[1]?.since).not.toBe('2000-01-01');
    expect(rows[2]).toMatchObject({ price: 99000, since: '2000-01-01' });

    await sql`insert into users (id, username, full_name, role, password_hash) values (${ID(3)}, 'manager.rev10', 'Manager', 'MANAGER', 'x')`;
    await sql`insert into kpi_definitions (id, series_id, name, metric, period, valid_from, created_by)
      values (${ID(4)}, ${ID(5)}, 'Nominal', 'nominal_transaksi', 'MONTHLY', '2026-12-01', ${ID(3)})`;
  });
});
