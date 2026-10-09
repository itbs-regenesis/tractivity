import { beforeAll, describe, expect, it } from 'vitest';
import { newId } from '../../src/server/db/ids';
import { createOutlet, createProduct, createUser, expectDbError, openConnections } from './helpers';

const { appSql: app, migratorSql: owner, appDb } = openConnections();

const INSUFFICIENT_PRIVILEGE = '42501';
const RESTRICT_VIOLATION = '23001'; // raised by our triggers

let userId: string;
let outletId: string;
let productId: string;
let movementId: string;
let orderId: string;
let lineId: string;

beforeAll(async () => {
  userId = await createUser(appDb);
  outletId = (await createOutlet(appDb)).id;
  productId = await createProduct(appDb);

  movementId = newId();
  await app`insert into stock_movements (id, outlet_id, product_id, type, qty_delta, ref_type, created_by)
    values (${movementId}, ${outletId}, ${productId}, 'opening', 6, 'opening', ${userId})`;

  orderId = newId();
  await app`insert into sales_orders (id, receipt_no, client_uuid, outlet_id, created_by, occurred_at, business_date,
      gross_subtotal, discount_total, grand_total)
    values (${orderId}, ${`T-${newId().slice(-10)}`}, ${newId()}, ${outletId}, ${userId}, now(), '2026-10-09', 100000, 0, 100000)`;

  lineId = newId();
  await app`insert into sales_order_lines (id, order_id, product_id, sku_code_snapshot, product_name_snapshot, qty,
      unit_price, line_subtotal, line_total)
    values (${lineId}, ${orderId}, ${productId}, 'SKU', 'Produk', 1, 100000, 100000, 100000)`;

  const promotionId = newId();
  await app`insert into promotions (id, name, type, params, starts_at, ends_at, created_by)
    values (${promotionId}, 'Promo uji', 'PERCENT_OFF', '{"percent":"10"}'::jsonb, now(), now() + interval '1 day', ${userId})`;
  await app`insert into order_promotions (order_id, promotion_id, scope, amount)
    values (${orderId}, ${promotionId}, 'line', 5000)`;
  await app`insert into audit_log (id, actor_user_id, action, entity_type, entity_id)
    values (${newId()}, ${userId}, 'test.created', 'test', 'x')`;
  await app`insert into stock_opening_counts (outlet_id, product_id, counted_qty, counted_by)
    values (${outletId}, ${productId}, 6, ${userId})`;
});

/** Tables whose rows may only be inserted, with the statements that try to change them. */
function appendOnlyTables(): Array<{
  table: string;
  update: string;
  remove: string;
  params: string[];
}> {
  return [
    {
      table: 'stock_movements',
      update: 'update stock_movements set qty_delta = 99 where id = $1',
      remove: 'delete from stock_movements where id = $1',
      params: [movementId],
    },
    {
      table: 'audit_log',
      update: "update audit_log set action = 'tampered' where entity_type = 'test'",
      remove: "delete from audit_log where entity_type = 'test'",
      params: [],
    },
    {
      table: 'sales_order_lines',
      update: 'update sales_order_lines set qty = 2 where id = $1',
      remove: 'delete from sales_order_lines where id = $1',
      params: [lineId],
    },
    {
      table: 'order_promotions',
      update: 'update order_promotions set amount = 1 where order_id = $1',
      remove: 'delete from order_promotions where order_id = $1',
      params: [orderId],
    },
    {
      table: 'stock_opening_counts',
      update: 'update stock_opening_counts set counted_qty = 1 where outlet_id = $1',
      remove: 'delete from stock_opening_counts where outlet_id = $1',
      params: [outletId],
    },
  ];
}

const PROTECTED = [
  'stock_movements',
  'audit_log',
  'sales_order_lines',
  'order_promotions',
  'stock_opening_counts',
  'sales_orders',
];

describe('append only tables: layer 1, the application role has no privilege', () => {
  it('UPDATE and DELETE are denied on every append only table', async () => {
    for (const t of appendOnlyTables()) {
      expect(
        (await expectDbError(() => app.unsafe(t.update, t.params))).code,
        `${t.table} update`,
      ).toBe(INSUFFICIENT_PRIVILEGE);
      expect(
        (await expectDbError(() => app.unsafe(t.remove, t.params))).code,
        `${t.table} delete`,
      ).toBe(INSUFFICIENT_PRIVILEGE);
    }
  });

  it('TRUNCATE is denied on every protected table', async () => {
    for (const table of PROTECTED) {
      expect(
        (await expectDbError(() => app.unsafe(`truncate table ${table} cascade`))).code,
        table,
      ).toBe(INSUFFICIENT_PRIVILEGE);
    }
  });

  it('the application role can still insert and read', async () => {
    const rows = await app`select count(*)::int as n from stock_movements where id = ${movementId}`;
    expect(rows[0]?.n).toBe(1);
  });
});

describe('append only tables: layer 2, triggers stop even the table owner', () => {
  // The migrator owns the tables, so privileges do not stop it. Only the triggers do.
  it("the owner's UPDATE and DELETE raise APPEND_ONLY on every append only table", async () => {
    for (const t of appendOnlyTables()) {
      const update = await expectDbError(() => owner.unsafe(t.update, t.params));
      expect(update.code, `${t.table} update`).toBe(RESTRICT_VIOLATION);
      expect(update.message).toMatch(/APPEND_ONLY/);

      const remove = await expectDbError(() => owner.unsafe(t.remove, t.params));
      expect(remove.code, `${t.table} delete`).toBe(RESTRICT_VIOLATION);
      expect(remove.message).toMatch(/APPEND_ONLY/);
    }
  });

  it("the owner's TRUNCATE raises on every protected table", async () => {
    for (const table of PROTECTED) {
      const error = await expectDbError(() => owner.unsafe(`truncate table ${table} cascade`));
      expect(error.code, table).toBe(RESTRICT_VIOLATION);
    }
  });

  it('the rows are still there and unchanged after all those attempts', async () => {
    const [m] = await owner`select qty_delta from stock_movements where id = ${movementId}`;
    expect(m?.qty_delta).toBe(6);
    const [a] = await owner`select action from audit_log where entity_type = 'test'`;
    expect(a?.action).toBe('test.created');
    const [o] = await owner`select amount from order_promotions where order_id = ${orderId}`;
    expect(Number(o?.amount)).toBe(5000);
  });
});

describe('a sale is immutable except completed -> voided', () => {
  async function freshOrder(): Promise<string> {
    const id = newId();
    await app`insert into sales_orders (id, receipt_no, client_uuid, outlet_id, created_by, occurred_at, business_date,
        gross_subtotal, discount_total, grand_total)
      values (${id}, ${`T-${newId().slice(-10)}`}, ${newId()}, ${outletId}, ${userId}, now(), '2026-10-09', 50000, 5000, 45000)`;
    return id;
  }

  it('cannot be deleted by the app role or the owner', async () => {
    const id = await freshOrder();
    expect((await expectDbError(() => app`delete from sales_orders where id = ${id}`)).code).toBe(
      INSUFFICIENT_PRIVILEGE,
    );
    const ownerError = await expectDbError(() => owner`delete from sales_orders where id = ${id}`);
    expect(ownerError.code).toBe(RESTRICT_VIOLATION);
    expect(ownerError.message).toMatch(/IMMUTABLE/);
  });

  it('cannot change any business field, even to an equal looking value', async () => {
    const id = await freshOrder();
    for (const statement of [
      app`update sales_orders set note = 'diubah' where id = ${id}`,
      app`update sales_orders set grand_total = 1, gross_subtotal = 1, discount_total = 0 where id = ${id}`,
      app`update sales_orders set receipt_no = 'T-OTHER' where id = ${id}`,
      app`update sales_orders set business_date = '2026-01-01' where id = ${id}`,
      app`update sales_orders set outlet_id = ${(await createOutlet(appDb)).id} where id = ${id}`,
    ]) {
      const error = await expectDbError(() => statement);
      expect(error.code).toBe(RESTRICT_VIOLATION);
      expect(error.message).toMatch(/IMMUTABLE/);
    }
  });

  it('can be voided once, with who, when and why', async () => {
    const id = await freshOrder();
    await app`update sales_orders set status = 'voided', voided_at = now(), voided_by = ${userId}, void_reason = 'Salah input' where id = ${id}`;
    const [row] = await app`select status, void_reason from sales_orders where id = ${id}`;
    expect(row).toEqual({ status: 'voided', void_reason: 'Salah input' });
  });

  it('cannot be voided without the details (CHECK) or changed again once voided (trigger)', async () => {
    const id = await freshOrder();
    const incomplete = await expectDbError(
      () => app`update sales_orders set status = 'voided' where id = ${id}`,
    );
    expect(incomplete.code).toBe('23514');

    await app`update sales_orders set status = 'voided', voided_at = now(), voided_by = ${userId}, void_reason = 'Salah input' where id = ${id}`;
    for (const statement of [
      app`update sales_orders set void_reason = 'alasan lain' where id = ${id}`,
      app`update sales_orders set status = 'completed', voided_at = null, voided_by = null, void_reason = null where id = ${id}`,
    ]) {
      const error = await expectDbError(() => statement);
      expect(error.code).toBe(RESTRICT_VIOLATION);
      expect(error.message).toMatch(/IMMUTABLE/);
    }
  });
});
