import { beforeAll, describe, expect, it } from 'vitest';
import { newId } from '../../src/server/db/ids';
import { createOutlet, createProduct, createUser, expectDbError, openConnections } from './helpers';

const { appSql: sql, appDb } = openConnections();

const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';
const EXCLUSION_VIOLATION = '23P01';
const FOREIGN_KEY_VIOLATION = '23503';

let userId: string;
let outletId: string;
let productId: string;

beforeAll(async () => {
  userId = await createUser(appDb);
  outletId = (await createOutlet(appDb)).id;
  productId = await createProduct(appDb);
});

type Case = { name: string; run: () => PromiseLike<unknown>; code: string; constraint?: string };

async function expectRejected(cases: Case[]) {
  for (const c of cases) {
    const error = await expectDbError(c.run);
    expect(error.code, `${c.name}: ${error.message}`).toBe(c.code);
    if (c.constraint) expect(error.constraint, c.name).toBe(c.constraint);
  }
}

const day = (n: number) => new Date(Date.UTC(2026, 0, 1 + n));

describe('stock ledger constraints', () => {
  const movement = (over: Record<string, unknown>) => {
    const row = {
      id: newId(),
      outlet_id: outletId,
      product_id: productId,
      type: 'restock_in',
      qty_delta: 5,
      ref_type: 'direct_entry',
      reason: null,
      created_by: userId,
      ...over,
    };
    return sql`insert into stock_movements (id, outlet_id, product_id, type, qty_delta, ref_type, reason, created_by)
      values (${row.id as string}, ${row.outlet_id as string}, ${row.product_id as string}, ${row.type as string},
              ${row.qty_delta as number}, ${row.ref_type as string}, ${row.reason as string | null}, ${row.created_by as string})`;
  };

  it('rejects a zero delta, a wrong direction for the type, and an unknown type or reference', async () => {
    await expectRejected([
      {
        // an adjustment may go either way, so only the non zero rule can reject it
        name: 'zero delta',
        run: () => movement({ type: 'adjustment', qty_delta: 0, reason: 'hitung ulang' }),
        code: CHECK_VIOLATION,
        constraint: 'stock_movements_nonzero_chk',
      },
      {
        name: 'sale adds stock',
        run: () => movement({ type: 'sale', qty_delta: 1 }),
        code: CHECK_VIOLATION,
        constraint: 'stock_movements_direction_chk',
      },
      {
        name: 'gift adds stock',
        run: () => movement({ type: 'gift_out', qty_delta: 2 }),
        code: CHECK_VIOLATION,
        constraint: 'stock_movements_direction_chk',
      },
      {
        name: 'restock removes stock',
        run: () => movement({ type: 'restock_in', qty_delta: -1 }),
        code: CHECK_VIOLATION,
        constraint: 'stock_movements_direction_chk',
      },
      {
        name: 'opening removes stock',
        run: () => movement({ type: 'opening', qty_delta: -1 }),
        code: CHECK_VIOLATION,
        constraint: 'stock_movements_direction_chk',
      },
      {
        name: 'void_sale removes stock',
        run: () => movement({ type: 'void_sale', qty_delta: -1 }),
        code: CHECK_VIOLATION,
        constraint: 'stock_movements_direction_chk',
      },
      {
        name: 'return_in removes stock',
        run: () => movement({ type: 'return_in', qty_delta: -1 }),
        code: CHECK_VIOLATION,
        constraint: 'stock_movements_direction_chk',
      },
      // rejected by two CHECKs at once (type list and direction); Postgres reports one of them
      { name: 'unknown type', run: () => movement({ type: 'steal' }), code: CHECK_VIOLATION },
      {
        name: 'unknown reference type',
        run: () => movement({ ref_type: 'nothing' }),
        code: CHECK_VIOLATION,
        constraint: 'stock_movements_ref_type_chk',
      },
      {
        name: 'adjustment without reason',
        run: () => movement({ type: 'adjustment', qty_delta: -1, reason: null }),
        code: CHECK_VIOLATION,
        constraint: 'stock_movements_adjustment_reason_chk',
      },
      {
        name: 'adjustment with blank reason',
        run: () => movement({ type: 'adjustment', qty_delta: 1, reason: '   ' }),
        code: CHECK_VIOLATION,
        constraint: 'stock_movements_adjustment_reason_chk',
      },
    ]);
  });

  it('accepts an adjustment in either direction when it has a reason', async () => {
    await movement({ type: 'adjustment', qty_delta: 3, reason: 'salah hitung' });
    await movement({ type: 'adjustment', qty_delta: -3, reason: 'rusak' });
  });

  it('rejects movements for an outlet, product or user that does not exist', async () => {
    await expectRejected([
      {
        name: 'unknown outlet',
        run: () => movement({ outlet_id: newId() }),
        code: FOREIGN_KEY_VIOLATION,
      },
      {
        name: 'unknown product',
        run: () => movement({ product_id: newId() }),
        code: FOREIGN_KEY_VIOLATION,
      },
      {
        name: 'unknown user',
        run: () => movement({ created_by: newId() }),
        code: FOREIGN_KEY_VIOLATION,
      },
    ]);
  });

  it('never lets a balance go negative, even when the service is bypassed', async () => {
    const o = (await createOutlet(appDb)).id;
    const p = await createProduct(appDb);
    await sql`insert into stock_balances (outlet_id, product_id, qty_on_hand) values (${o}, ${p}, 2)`;
    await expectRejected([
      {
        name: 'update to negative',
        run: () =>
          sql`update stock_balances set qty_on_hand = -1 where outlet_id = ${o} and product_id = ${p}`,
        code: CHECK_VIOLATION,
        constraint: 'stock_balances_nonnegative_chk',
      },
      {
        name: 'decrement past zero',
        run: () =>
          sql`update stock_balances set qty_on_hand = qty_on_hand - 3 where outlet_id = ${o} and product_id = ${p}`,
        code: CHECK_VIOLATION,
        constraint: 'stock_balances_nonnegative_chk',
      },
      {
        name: 'insert negative for a real position',
        run: async () => {
          const p2 = await createProduct(appDb);
          await sql`insert into stock_balances (outlet_id, product_id, qty_on_hand) values (${o}, ${p2}, -1)`;
        },
        code: CHECK_VIOLATION,
        constraint: 'stock_balances_nonnegative_chk',
      },
    ]);
  });

  it('allows a SKU to be opened at an outlet exactly once', async () => {
    const o = (await createOutlet(appDb)).id;
    const p = await createProduct(appDb);
    await sql`insert into stock_opening_counts (outlet_id, product_id, counted_qty, counted_by) values (${o}, ${p}, 6, ${userId})`;
    await expectRejected([
      {
        name: 'second opening count',
        run: () =>
          sql`insert into stock_opening_counts (outlet_id, product_id, counted_qty, counted_by) values (${o}, ${p}, 4, ${userId})`,
        code: UNIQUE_VIOLATION,
        constraint: 'stock_opening_counts_pkey',
      },
      {
        name: 'negative count',
        run: async () => {
          const p2 = await createProduct(appDb);
          await sql`insert into stock_opening_counts (outlet_id, product_id, counted_qty, counted_by) values (${o}, ${p2}, -1, ${userId})`;
        },
        code: CHECK_VIOLATION,
        constraint: 'stock_opening_counts_qty_chk',
      },
    ]);
    // an explicit zero count is a valid record
    const p3 = await createProduct(appDb);
    await sql`insert into stock_opening_counts (outlet_id, product_id, counted_qty, counted_by) values (${o}, ${p3}, 0, ${userId})`;
  });
});

describe('outlet price ranges never overlap', () => {
  it('rejects overlaps, accepts adjacent ranges and other products or outlets', async () => {
    const o = (await createOutlet(appDb)).id;
    const o2 = (await createOutlet(appDb)).id;
    const p = await createProduct(appDb);
    const p2 = await createProduct(appDb);
    const price = (outlet: string, product: string, from: Date, to: Date | null) =>
      sql`insert into outlet_prices (id, outlet_id, product_id, price, valid_from, valid_to)
          values (${newId()}, ${outlet}, ${product}, 90000, ${from}, ${to})`;

    await price(o, p, day(0), day(10)); // [0, 10)

    await expectRejected([
      {
        name: 'starts inside',
        run: () => price(o, p, day(5), day(15)),
        code: EXCLUSION_VIOLATION,
        constraint: 'outlet_prices_no_overlap',
      },
      {
        name: 'ends inside',
        run: () => price(o, p, day(-5), day(3)),
        code: EXCLUSION_VIOLATION,
        constraint: 'outlet_prices_no_overlap',
      },
      {
        name: 'contained',
        run: () => price(o, p, day(2), day(4)),
        code: EXCLUSION_VIOLATION,
        constraint: 'outlet_prices_no_overlap',
      },
      {
        name: 'contains',
        run: () => price(o, p, day(-1), day(11)),
        code: EXCLUSION_VIOLATION,
        constraint: 'outlet_prices_no_overlap',
      },
      {
        name: 'open ended overlapping',
        run: () => price(o, p, day(9), null),
        code: EXCLUSION_VIOLATION,
        constraint: 'outlet_prices_no_overlap',
      },
      {
        name: 'identical',
        run: () => price(o, p, day(0), day(10)),
        code: EXCLUSION_VIOLATION,
        constraint: 'outlet_prices_no_overlap',
      },
      {
        name: 'empty range',
        run: () => price(o, p, day(20), day(20)),
        code: CHECK_VIOLATION,
        constraint: 'outlet_prices_range_chk',
      },
      {
        name: 'reversed range',
        run: () => price(o, p, day(30), day(25)),
        code: CHECK_VIOLATION,
        constraint: 'outlet_prices_range_chk',
      },
    ]);

    await price(o, p, day(10), day(20)); // starts exactly where the last one ends: allowed
    await price(o, p, day(20), null); // open ended after everything
    await price(o, p2, day(0), day(10)); // another product
    await price(o2, p, day(0), day(10)); // another outlet

    await expectRejected([
      {
        name: 'after an open ended range',
        run: () => price(o, p, day(100), day(110)),
        code: EXCLUSION_VIOLATION,
        constraint: 'outlet_prices_no_overlap',
      },
      {
        name: 'negative price',
        run: () =>
          sql`insert into outlet_prices (id, outlet_id, product_id, price, valid_from) values (${newId()}, ${o2}, ${p2}, -1, ${day(0)})`,
        code: CHECK_VIOLATION,
        constraint: 'outlet_prices_price_chk',
      },
    ]);
  });
});

describe('master data constraints', () => {
  it('products: unique SKU and barcode, many products without a barcode, no negative price', async () => {
    const sku = `SKU-${newId().slice(-8).toUpperCase()}`;
    const insert = (s: string, barcode: string | null, price = 1000) =>
      sql`insert into products (id, sku_code, name, category, base_price, barcode)
          values (${newId()}, ${s}, 'x', 'y', ${price}, ${barcode})`;
    await insert(sku, '8999999000011');
    await insert(`${sku}-B`, null);
    await insert(`${sku}-C`, null); // NULL barcodes never collide
    await expectRejected([
      {
        name: 'duplicate sku',
        run: () => insert(sku, null),
        code: UNIQUE_VIOLATION,
        constraint: 'products_sku_code_key',
      },
      {
        name: 'duplicate barcode',
        run: () => insert(`${sku}-D`, '8999999000011'),
        code: UNIQUE_VIOLATION,
        constraint: 'products_barcode_key',
      },
      {
        name: 'malformed barcode',
        run: () => insert(`${sku}-E`, 'ABC'),
        code: CHECK_VIOLATION,
        constraint: 'products_barcode_format_chk',
      },
      {
        name: 'negative price',
        run: () => insert(`${sku}-F`, null, -5),
        code: CHECK_VIOLATION,
        constraint: 'products_base_price_chk',
      },
    ]);
  });

  it('users: lowercase usernames, known roles, unique', async () => {
    const insert = (username: string, role = 'sales') =>
      sql`insert into users (id, username, full_name, role, password_hash) values (${newId()}, ${username}, 'x', ${role}, 'h')`;
    const name = `ok${newId().slice(-10)}`;
    await insert(name);
    await expectRejected([
      {
        name: 'duplicate username',
        run: () => insert(name),
        code: UNIQUE_VIOLATION,
        constraint: 'users_username_key',
      },
      {
        name: 'uppercase username',
        run: () => insert('BigName'),
        code: CHECK_VIOLATION,
        constraint: 'users_username_format_chk',
      },
      {
        name: 'username with a space',
        run: () => insert('two words'),
        code: CHECK_VIOLATION,
        constraint: 'users_username_format_chk',
      },
      {
        name: 'unknown role',
        run: () => insert(`r${newId().slice(-10)}`, 'admin'),
        code: CHECK_VIOLATION,
        constraint: 'users_role_chk',
      },
    ]);
  });

  it('outlets: code format and initialization fields move together', async () => {
    const insert = (code: string, initializedBy: string | null, initializedAt: Date | null) =>
      sql`insert into outlets (id, code, name, city, initialized_by, stock_initialized_at)
          values (${newId()}, ${code}, 'x', 'y', ${initializedBy}, ${initializedAt})`;
    const code = `Q${newId().slice(-6).toUpperCase()}`;
    await insert(code, null, null);
    await expectRejected([
      {
        name: 'duplicate code',
        run: () => insert(code, null, null),
        code: UNIQUE_VIOLATION,
        constraint: 'outlets_code_key',
      },
      {
        name: 'lowercase code',
        run: () => insert('grd-pik', null, null),
        code: CHECK_VIOLATION,
        constraint: 'outlets_code_format_chk',
      },
      {
        name: 'initialized without who',
        run: () => insert(`R${newId().slice(-6).toUpperCase()}`, null, new Date()),
        code: CHECK_VIOLATION,
        constraint: 'outlets_initialization_pair_chk',
      },
      {
        name: 'who without when',
        run: () => insert(`S${newId().slice(-6).toUpperCase()}`, userId, null),
        code: CHECK_VIOLATION,
        constraint: 'outlets_initialization_pair_chk',
      },
    ]);
  });

  it('outlet sessions: a user has at most one open session', async () => {
    const u = await createUser(appDb);
    const o = (await createOutlet(appDb)).id;
    const open = () =>
      sql`insert into outlet_sessions (id, user_id, outlet_id) values (${newId()}, ${u}, ${o})`;
    await open();
    await expectRejected([
      {
        name: 'second open session',
        run: open,
        code: UNIQUE_VIOLATION,
        constraint: 'outlet_sessions_one_open_per_user_idx',
      },
    ]);
    await sql`update outlet_sessions set ended_at = now() where user_id = ${u} and ended_at is null`;
    await open(); // allowed again once the previous one ended
  });
});

describe('sales constraints', () => {
  const order = (over: Record<string, unknown> = {}) => {
    const o = {
      id: newId(),
      receipt_no: `T-${newId().slice(-10)}`,
      client_uuid: newId(),
      created_by: userId,
      gross: 100_000,
      discount: 10_000,
      grand: 90_000,
      status: 'completed',
      is_backdated: false,
      backdated_reason: null,
      voided_at: null,
      voided_by: null,
      void_reason: null,
      ...over,
    };
    return sql`insert into sales_orders (id, receipt_no, client_uuid, outlet_id, created_by, occurred_at, business_date,
        status, gross_subtotal, discount_total, grand_total, is_backdated, backdated_reason, voided_at, voided_by, void_reason)
      values (${o.id as string}, ${o.receipt_no as string}, ${o.client_uuid as string}, ${outletId}, ${o.created_by as string},
        now(), '2026-10-09', ${o.status as string}, ${o.gross as number}, ${o.discount as number}, ${o.grand as number},
        ${o.is_backdated as boolean}, ${o.backdated_reason as string | null}, ${o.voided_at as Date | null},
        ${o.voided_by as string | null}, ${o.void_reason as string | null})`;
  };

  it('keeps the money equation: grand = gross - discount, discount within gross, no negatives', async () => {
    await order();
    await expectRejected([
      {
        name: 'grand total does not add up',
        run: () => order({ grand: 95_000 }),
        code: CHECK_VIOLATION,
        constraint: 'sales_orders_amounts_chk',
      },
      {
        name: 'discount above gross',
        run: () => order({ gross: 1_000, discount: 2_000, grand: -1_000 }),
        code: CHECK_VIOLATION,
        constraint: 'sales_orders_amounts_chk',
      },
      {
        name: 'negative discount',
        run: () => order({ discount: -1, grand: 100_001 }),
        code: CHECK_VIOLATION,
        constraint: 'sales_orders_amounts_chk',
      },
      {
        name: 'unknown status',
        run: () => order({ status: 'refunded' }),
        code: CHECK_VIOLATION,
        constraint: 'sales_orders_status_chk',
      },
    ]);
  });

  it('is idempotent per user and device key, and receipt numbers are unique', async () => {
    const clientUuid = newId();
    const receipt = `T-${newId().slice(-10)}`;
    await order({ client_uuid: clientUuid, receipt_no: receipt });
    await expectRejected([
      {
        name: 'same user and client_uuid',
        run: () => order({ client_uuid: clientUuid }),
        code: UNIQUE_VIOLATION,
        constraint: 'sales_orders_client_uuid_key',
      },
      {
        name: 'duplicate receipt number',
        run: () => order({ receipt_no: receipt }),
        code: UNIQUE_VIOLATION,
        constraint: 'sales_orders_receipt_no_key',
      },
    ]);
    // another user may reuse the same client_uuid
    const other = await createUser(appDb);
    await order({ client_uuid: clientUuid, created_by: other });
  });

  it('a voided sale must say who, when and why; a backdated sale must say why', async () => {
    await expectRejected([
      {
        name: 'voided without details',
        run: () => order({ status: 'voided' }),
        code: CHECK_VIOLATION,
        constraint: 'sales_orders_void_chk',
      },
      {
        name: 'completed with void details',
        run: () => order({ voided_at: new Date(), voided_by: userId, void_reason: 'x' }),
        code: CHECK_VIOLATION,
        constraint: 'sales_orders_void_chk',
      },
      {
        name: 'backdated without reason',
        run: () => order({ is_backdated: true }),
        code: CHECK_VIOLATION,
        constraint: 'sales_orders_backdated_chk',
      },
      {
        name: 'backdated with blank reason',
        run: () => order({ is_backdated: true, backdated_reason: '  ' }),
        code: CHECK_VIOLATION,
        constraint: 'sales_orders_backdated_chk',
      },
    ]);
    await order({ is_backdated: true, backdated_reason: 'Nota kemarin belum dicatat' });
    await order({
      status: 'voided',
      voided_at: new Date(),
      voided_by: userId,
      void_reason: 'Salah input',
    });
  });

  it('lines: subtotal = price x qty, total = subtotal - discounts, gifts cost nothing', async () => {
    const orderId = newId();
    await order({ id: orderId });
    const line = (over: Record<string, unknown> = {}) => {
      const l = {
        qty: 2,
        unit: 50_000,
        subtotal: 100_000,
        discount: 10_000,
        alloc: 0,
        total: 90_000,
        gift: false,
        ...over,
      };
      return sql`insert into sales_order_lines (id, order_id, product_id, sku_code_snapshot, product_name_snapshot, qty,
          unit_price, line_subtotal, line_discount, basket_discount_alloc, line_total, is_gift)
        values (${newId()}, ${orderId}, ${productId}, 'SKU', 'Produk', ${l.qty as number}, ${l.unit as number},
          ${l.subtotal as number}, ${l.discount as number}, ${l.alloc as number}, ${l.total as number}, ${l.gift as boolean})`;
    };
    await line();
    await line({ qty: 1, unit: 85_000, subtotal: 85_000, discount: 0, total: 85_000 });
    await line({ qty: 1, unit: 0, subtotal: 0, discount: 0, total: 0, gift: true });
    await expectRejected([
      {
        name: 'zero quantity',
        run: () => line({ qty: 0, subtotal: 0, discount: 0, total: 0 }),
        code: CHECK_VIOLATION,
        constraint: 'sales_order_lines_qty_chk',
      },
      {
        name: 'subtotal is not price x qty',
        run: () => line({ subtotal: 99_000 }),
        code: CHECK_VIOLATION,
        constraint: 'sales_order_lines_amounts_chk',
      },
      {
        name: 'total is not subtotal minus discounts',
        run: () => line({ total: 91_000 }),
        code: CHECK_VIOLATION,
        constraint: 'sales_order_lines_amounts_chk',
      },
      {
        name: 'discounts above subtotal',
        run: () => line({ discount: 90_000, alloc: 20_000, total: -10_000 }),
        code: CHECK_VIOLATION,
        constraint: 'sales_order_lines_amounts_chk',
      },
      {
        name: 'negative basket allocation',
        run: () => line({ alloc: -1, total: 90_001 }),
        code: CHECK_VIOLATION,
        constraint: 'sales_order_lines_amounts_chk',
      },
      {
        name: 'priced gift',
        run: () => line({ gift: true }),
        code: CHECK_VIOLATION,
        constraint: 'sales_order_lines_gift_chk',
      },
    ]);
  });
});

describe('promotion constraints', () => {
  const promo = (over: Record<string, unknown> = {}) => {
    const p = {
      type: 'PERCENT_OFF',
      status: 'draft',
      params: { percent: '10' } as unknown,
      starts: day(0),
      ends: day(30),
      days: null as number[] | null,
      max: null as number | null,
      uses: 0,
      stacking: 'EXCLUSIVE',
      ...over,
    };
    return sql`insert into promotions (id, name, type, status, params, starts_at, ends_at, days_of_week, stacking_mode, max_total_uses, uses_count, created_by)
      values (${newId()}, 'Promo uji', ${p.type as string}, ${p.status as string}, ${sql.json(p.params as never)},
        ${p.starts as Date}, ${p.ends as Date}, ${p.days as number[] | null}, ${p.stacking as string}, ${p.max as number | null}, ${p.uses as number}, ${userId})`;
  };

  it('accepts every documented type and weekday set', async () => {
    for (const type of [
      'PERCENT_OFF',
      'AMOUNT_OFF_PER_UNIT',
      'FIXED_UNIT_PRICE',
      'TIERED_QTY',
      'BUY_X_GET_Y',
      'BUNDLE_PRICE',
      'BASKET_PERCENT',
      'BASKET_AMOUNT',
      'GIFT_WITH_PURCHASE',
    ]) {
      await promo({ type });
    }
    await promo({ days: [1, 2, 3, 4, 5, 6, 7] });
    await promo({ days: [6, 7], max: 100, uses: 100, stacking: 'STACKABLE' });
  });

  it('rejects malformed promotions', async () => {
    await expectRejected([
      {
        name: 'unknown type',
        run: () => promo({ type: 'FREE_MONEY' }),
        code: CHECK_VIOLATION,
        constraint: 'promotions_type_chk',
      },
      {
        name: 'unknown status',
        run: () => promo({ status: 'live' }),
        code: CHECK_VIOLATION,
        constraint: 'promotions_status_chk',
      },
      {
        name: 'unknown stacking mode',
        run: () => promo({ stacking: 'ALWAYS' }),
        code: CHECK_VIOLATION,
        constraint: 'promotions_stacking_chk',
      },
      {
        name: 'params is a JSON array',
        run: () => promo({ params: [1, 2] }),
        code: CHECK_VIOLATION,
        constraint: 'promotions_params_object_chk',
      },
      {
        name: 'params is a JSON string',
        run: () => promo({ params: 'percent=10' }),
        code: CHECK_VIOLATION,
        constraint: 'promotions_params_object_chk',
      },
      {
        name: 'params is a JSON number',
        run: () => promo({ params: 10 }),
        code: CHECK_VIOLATION,
        constraint: 'promotions_params_object_chk',
      },
      {
        name: 'ends before it starts',
        run: () => promo({ ends: day(-1) }),
        code: CHECK_VIOLATION,
        constraint: 'promotions_period_chk',
      },
      {
        name: 'weekday 0',
        run: () => promo({ days: [0, 1] }),
        code: CHECK_VIOLATION,
        constraint: 'promotions_days_chk',
      },
      {
        name: 'weekday 8',
        run: () => promo({ days: [8] }),
        code: CHECK_VIOLATION,
        constraint: 'promotions_days_chk',
      },
      {
        name: 'empty weekday list',
        run: () => promo({ days: [] }),
        code: CHECK_VIOLATION,
        constraint: 'promotions_days_chk',
      },
      {
        name: 'used more than the cap',
        run: () => promo({ max: 5, uses: 6 }),
        code: CHECK_VIOLATION,
        constraint: 'promotions_uses_chk',
      },
      {
        name: 'zero cap',
        run: () => promo({ max: 0 }),
        code: CHECK_VIOLATION,
        constraint: 'promotions_uses_chk',
      },
    ]);
  });
});

describe('requests and targets constraints', () => {
  const request = (over: Record<string, unknown> = {}) => {
    const r = {
      type: 'restock',
      status: 'pending',
      decided: false,
      received: false,
      note: null as string | null,
      ...over,
    };
    return sql`insert into stock_requests (id, type, outlet_id, requested_by, status, decided_by, decided_at, decision_note, received_at)
      values (${newId()}, ${r.type as string}, ${outletId}, ${userId}, ${r.status as string},
        ${r.decided ? userId : null}, ${r.decided ? new Date() : null}, ${r.note as string | null}, ${r.received ? new Date() : null})`;
  };

  it('requests: approved, rejected and received carry the decision; rejection carries a reason', async () => {
    await request();
    await request({ status: 'approved', decided: true });
    await request({ status: 'rejected', decided: true, note: 'Stok pusat kosong' });
    await request({ status: 'received', decided: true, received: true });
    await request({ status: 'cancelled' });
    await expectRejected([
      {
        name: 'approved without decision',
        run: () => request({ status: 'approved' }),
        code: CHECK_VIOLATION,
        constraint: 'stock_requests_decision_chk',
      },
      {
        name: 'rejected without a reason',
        run: () => request({ status: 'rejected', decided: true }),
        code: CHECK_VIOLATION,
        constraint: 'stock_requests_rejection_chk',
      },
      {
        name: 'received without a time',
        run: () => request({ status: 'received', decided: true }),
        code: CHECK_VIOLATION,
        constraint: 'stock_requests_received_chk',
      },
      {
        name: 'received time on a pending request',
        run: () => request({ received: true }),
        code: CHECK_VIOLATION,
        constraint: 'stock_requests_received_chk',
      },
      {
        name: 'unknown type',
        run: () => request({ type: 'gift' }),
        code: CHECK_VIOLATION,
        constraint: 'stock_requests_type_chk',
      },
    ]);
  });

  it('request items: one row per request and SKU (and order line), valid reasons and conditions', async () => {
    const [req] = await sql<{ id: string }[]>`
      insert into stock_requests (id, type, outlet_id, requested_by) values (${newId()}, 'adjustment', ${outletId}, ${userId}) returning id`;
    const requestId = req?.id ?? '';
    const item = (over: Record<string, unknown> = {}) => {
      const i = {
        product: productId,
        counted: 3,
        reason: 'rusak',
        condition: null as string | null,
        ...over,
      };
      return sql`insert into stock_request_items (id, request_id, product_id, counted_qty, reason_code, condition)
        values (${newId()}, ${requestId}, ${i.product as string}, ${i.counted as number}, ${i.reason as string | null}, ${i.condition as string | null})`;
    };
    await item();
    await expectRejected([
      {
        name: 'same SKU twice (NULL order line counts as equal)',
        run: () => item(),
        code: UNIQUE_VIOLATION,
        constraint: 'stock_request_items_unique_key',
      },
      {
        name: 'unknown reason',
        run: async () => item({ product: await createProduct(appDb), reason: 'bosan' }),
        code: CHECK_VIOLATION,
        constraint: 'stock_request_items_reason_chk',
      },
      {
        name: 'unknown condition',
        run: async () => item({ product: await createProduct(appDb), condition: 'broken' }),
        code: CHECK_VIOLATION,
        constraint: 'stock_request_items_condition_chk',
      },
      {
        name: 'negative count',
        run: async () => item({ product: await createProduct(appDb), counted: -1 }),
        code: CHECK_VIOLATION,
        constraint: 'stock_request_items_qty_chk',
      },
    ]);
    await item({ product: await createProduct(appDb), reason: 'kedaluwarsa' });
    await item({ product: await createProduct(appDb), reason: 'salah hitung' });
  });

  it('targets: one per BA per month, valid month text, no negatives', async () => {
    const u = await createUser(appDb);
    const target = (month: string, revenue = 1_000_000, qty = 10) =>
      sql`insert into sales_targets (id, user_id, year_month, revenue_target, qty_target) values (${newId()}, ${u}, ${month}, ${revenue}, ${qty})`;
    await target('2026-10');
    await expectRejected([
      {
        name: 'second target for the month',
        run: () => target('2026-10'),
        code: UNIQUE_VIOLATION,
        constraint: 'sales_targets_user_month_key',
      },
      {
        name: 'month 13',
        run: () => target('2026-13'),
        code: CHECK_VIOLATION,
        constraint: 'sales_targets_month_chk',
      },
      {
        name: 'month without zero pad',
        run: () => target('2026-1 '),
        code: CHECK_VIOLATION,
        constraint: 'sales_targets_month_chk',
      },
      {
        name: 'negative revenue',
        run: () => target('2026-11', -1),
        code: CHECK_VIOLATION,
        constraint: 'sales_targets_amounts_chk',
      },
    ]);
  });
});
