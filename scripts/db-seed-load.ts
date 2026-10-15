// Builds a scratch database with about one million sale lines to prove the dashboard queries
// scale (spec section 11). It never touches the development database:
//   pnpm db:seed:load                 250.000 sales x 4 lines over 90 days, in database "uriage_load"
//   pnpm db:seed:load --orders 50000  a smaller set
// The data is generated in a few set based statements, but it is a consistent ledger: every sale
// line has its `sale` movement, every outlet is counted, and every balance equals its movements.
import { readFileSync } from 'node:fs';
import postgres from 'postgres';
import { createDb } from '../src/server/db/client';
import { runMigrations } from '../src/server/db/migrate';
import { reconcile } from '../src/server/ledger/reconcile';
import { seedBase } from '../src/server/seed/base';

const ADMIN =
  process.env.LOAD_ADMIN_URL ?? 'postgres://postgres:postgres_dev@127.0.0.1:5432/postgres';
const NAME = process.env.LOAD_DB_NAME ?? 'uriage_load';
const HOST = process.env.LOAD_DB_HOST ?? '127.0.0.1:5432';
export const LOAD_APP_URL = `postgres://uriage_app:uriage_app_dev@${HOST}/${NAME}`;
const MIGRATOR = `postgres://uriage_migrator:uriage_migrator_dev@${HOST}/${NAME}`;

const arg = (flag: string, fallback: number) => {
  const at = process.argv.indexOf(flag);
  const value = at >= 0 ? Number(process.argv[at + 1]) : fallback;
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
};
const ORDERS = arg('--orders', 250_000);
const DAYS = arg('--days', 90);
const LINES = 4;

if (process.env.NODE_ENV === 'production') {
  process.stderr.write('db:seed:load: refusing to run with NODE_ENV=production\n');
  process.exit(1);
}

const log = (message: string) => process.stdout.write(`db:seed:load: ${message}\n`);
const took = (from: number) => `${((Date.now() - from) / 1000).toFixed(1)} s`;

// 1. a fresh database owned by the migrator role
const admin = postgres(ADMIN, { max: 1, onnotice: () => {} });
try {
  await admin.unsafe(`DROP DATABASE IF EXISTS ${NAME} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${NAME} OWNER uriage_migrator`);
} finally {
  await admin.end({ timeout: 5 });
}
const bootstrap = readFileSync('docker/db/init/schema-bootstrap.psql', 'utf8');
const owner = postgres(MIGRATOR, { max: 1, onnotice: () => {} });
try {
  await owner.unsafe('DROP SCHEMA IF EXISTS public CASCADE');
  await owner.unsafe('CREATE SCHEMA public');
  await owner.unsafe(bootstrap);
} finally {
  await owner.end({ timeout: 5 });
}
await runMigrations(MIGRATOR);
log(`database "${NAME}" created and migrated`);

// 2. the usual base data (users, outlets, products, promotions, targets)
// one connection: the temp tables below live in a single session
const sql = postgres(LOAD_APP_URL, { max: 1, onnotice: () => {} });
try {
  await seedBase(createDb(sql));

  const started = Date.now();
  await sql.unsafe(`
    create temp table tmp_orders on commit preserve rows as
    select g,
           gen_random_uuid() as id,
           (select array_agg(id order by code) from outlets where code like 'GRD-%') as outlets,
           (select array_agg(id order by username) from users where role = 'sales') as bas,
           ((now() at time zone 'Asia/Jakarta')::date - (g % ${DAYS}))::date as business_date,
           (10 + (g % 12)) as hour,
           (g * 7919) % 60 as minute
    from generate_series(1, ${ORDERS}) g;

    create temp table tmp_lines on commit preserve rows as
    select gen_random_uuid() as id, o.id as order_id, o.g, k,
           p.id as product_id, p.sku_code, p.name, p.base_price as unit_price,
           1 + ((o.g + k) % 3) as qty
    from tmp_orders o
    cross join generate_series(1, ${LINES}) k
    join (select id, sku_code, name, base_price, row_number() over (order by sku_code) as rn
          from products) p on p.rn = 1 + ((o.g * 7 + k * 13) % (select count(*) from products));
  `);
  log(`generated ${ORDERS} sales and ${ORDERS * LINES} lines in memory (${took(started)})`);

  const t1 = Date.now();
  await sql.unsafe(`
    insert into sales_orders (id, receipt_no, client_uuid, outlet_id, created_by, occurred_at, created_at,
                              business_date, status, gross_subtotal, discount_total, grand_total,
                              voided_at, voided_by, void_reason)
    select o.id, 'LOAD-' || o.g, gen_random_uuid(),
           o.outlets[1 + (o.g % cardinality(o.outlets))],
           o.bas[1 + ((o.g / 3) % cardinality(o.bas))],
           (o.business_date::timestamp + make_interval(hours => o.hour, mins => o.minute)) at time zone 'Asia/Jakarta',
           (o.business_date::timestamp + make_interval(hours => o.hour, mins => o.minute)) at time zone 'Asia/Jakarta',
           o.business_date,
           case when o.g % 40 = 0 then 'voided' else 'completed' end,
           s.gross, s.discount, s.gross - s.discount,
           case when o.g % 40 = 0 then ((o.business_date::timestamp + make_interval(hours => o.hour, mins => o.minute)) at time zone 'Asia/Jakarta') + interval '10 minutes' end,
           case when o.g % 40 = 0 then o.bas[1 + ((o.g / 3) % cardinality(o.bas))] end,
           case when o.g % 40 = 0 then 'data uji beban' end
    from tmp_orders o
    join (select order_id,
                 sum(unit_price * qty) as gross,
                 sum(case when k = 1 and g % 5 = 0 then (unit_price * qty) / 10 else 0 end) as discount
          from tmp_lines group by order_id) s on s.order_id = o.id;
  `);
  await sql.unsafe(`
    insert into sales_order_lines (id, order_id, product_id, sku_code_snapshot, product_name_snapshot,
                                   qty, unit_price, line_subtotal, line_discount, line_total)
    select id, order_id, product_id, sku_code, name, qty, unit_price, unit_price * qty,
           case when k = 1 and g % 5 = 0 then (unit_price * qty) / 10 else 0 end,
           unit_price * qty - case when k = 1 and g % 5 = 0 then (unit_price * qty) / 10 else 0 end
    from tmp_lines;
  `);
  log(`sales and lines inserted (${took(t1)})`);

  // 3. the ledger: a large count at the start, then one sale movement per line of a completed sale
  const t2 = Date.now();
  const [spv] = await sql<{ id: string }[]>`select id from users where username = 'spv1'`;
  await sql.unsafe(`
    update outlets set stock_initialized_at = now() - interval '${DAYS + 5} days',
                       initialized_by = '${spv?.id}'::uuid
    where code like 'GRD-%';

    insert into stock_opening_counts (outlet_id, product_id, counted_qty, counted_by)
    select o.id, p.id, 100000, '${spv?.id}'::uuid
    from outlets o cross join products p where o.code like 'GRD-%';

    insert into stock_movements (id, outlet_id, product_id, type, qty_delta, ref_type, created_by, created_at)
    select gen_random_uuid(), o.id, p.id, 'opening', 100000, 'opening', '${spv?.id}'::uuid,
           now() - interval '${DAYS + 5} days'
    from outlets o cross join products p where o.code like 'GRD-%';

    insert into stock_movements (id, outlet_id, product_id, type, qty_delta, ref_type, ref_id, created_by, created_at)
    select gen_random_uuid(), so.outlet_id, l.product_id, 'sale', -l.qty, 'sales_order', so.id,
           so.created_by, so.created_at
    from sales_order_lines l join sales_orders so on so.id = l.order_id where so.status = 'completed';

    insert into stock_movements (id, outlet_id, product_id, type, qty_delta, ref_type, ref_id, created_by, created_at)
    select gen_random_uuid(), so.outlet_id, l.product_id, 'sale', -l.qty, 'sales_order', so.id,
           so.created_by, so.created_at
    from sales_order_lines l join sales_orders so on so.id = l.order_id where so.status = 'voided';

    insert into stock_movements (id, outlet_id, product_id, type, qty_delta, ref_type, ref_id, created_by, created_at)
    select gen_random_uuid(), so.outlet_id, l.product_id, 'void_sale', l.qty, 'sales_order', so.id,
           so.voided_by, so.voided_at
    from sales_order_lines l join sales_orders so on so.id = l.order_id where so.status = 'voided';

    insert into stock_balances (outlet_id, product_id, qty_on_hand)
    select outlet_id, product_id, sum(qty_delta) from stock_movements group by 1, 2
    on conflict (outlet_id, product_id) do update set qty_on_hand = excluded.qty_on_hand;
  `);
  log(`ledger and balances written (${took(t2)})`);

  await sql.unsafe('analyze');
  const check = await reconcile(createDb(sql));
  const [counts] = await sql<{ orders: string; lines: string; movements: string }[]>`
    select (select count(*) from sales_orders) as orders,
           (select count(*) from sales_order_lines) as lines,
           (select count(*) from stock_movements) as movements`;
  log(`${counts?.orders} sales, ${counts?.lines} lines, ${counts?.movements} movements`);
  if (check.drift.length > 0) {
    log(`FAILED: ${check.drift.length} positions out of balance`);
    process.exit(1);
  }
  log(`ledger reconciled: ${check.positions} positions, zero drift`);
  log(`run "pnpm perf:report" to measure the dashboard queries on it`);
} finally {
  await sql.end({ timeout: 5 });
}
