// Measures the dashboard and write paths on the load database (pnpm db:seed:load) and writes
// docs/PERFORMANCE.md with the timings and the EXPLAIN (ANALYZE, BUFFERS) plans.
//   pnpm perf:report
import { writeFileSync } from 'node:fs';
import postgres from 'postgres';
import { addDays, type BusinessDate, businessDateOf } from '../src/domain/dates';
import { createDb } from '../src/server/db/client';
import {
  anomalies,
  breakdown,
  feed,
  heatmap,
  kpis,
  ledgerOf,
  overview,
  positions,
  promoPerformance,
  restockSuggestions,
  stockMatrix,
} from '../src/server/services/analytics';
import { selectOutlet } from '../src/server/services/outlet-session';
import { simulate } from '../src/server/services/promotion-admin';
import { createSale, voidSale } from '../src/server/services/sales';
import { listTargets } from '../src/server/services/targets';
import { LOAD_APP_URL } from './db-seed-load-config';

const URL = process.env.LOAD_APP_URL ?? LOAD_APP_URL;
const RUNS = 20;

type Captured = { query: string; params: unknown[] };
const captured: Captured[] = [];
let capturing = false;

const sql = postgres(URL, {
  max: 4,
  onnotice: () => {},
  debug: (_connection, query, params) => {
    if (capturing) captured.push({ query, params: params as unknown[] });
  },
});
const db = createDb(sql);

const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0;
};

async function time(name: string, fn: () => Promise<unknown>) {
  await fn(); // warm up: plan cache and buffers
  const samples: number[] = [];
  for (let i = 0; i < RUNS; i += 1) {
    const start = performance.now();
    await fn();
    samples.push(performance.now() - start);
  }
  return {
    name,
    p50: percentile(samples, 50),
    p95: percentile(samples, 95),
    max: Math.max(...samples),
  };
}

const now = new Date();
const today = businessDateOf(now);
const f7 = { from: addDays(today, -6) as BusinessDate, to: today };
const f30 = { from: addDays(today, -29) as BusinessDate, to: today };
const month = today.slice(0, 7) as never;

const [outlet] = await sql<{ id: string }[]>`select id from outlets where code = 'GRD-PIK'`;
const [product] = await sql<{ id: string }[]>`select id from products order by sku_code limit 1`;
const [secondProduct, thirdProduct] = await sql<
  { id: string }[]
>`select id from products order by sku_code offset 1 limit 2`;
const [ba] = await sql<{ id: string; username: string; full_name: string }[]>`
  select id, username, full_name from users where username = 'ba01'`;
if (!outlet || !product || !ba) throw new Error('run pnpm db:seed:load first');
const baUser = {
  id: ba.id,
  username: ba.username,
  fullName: ba.full_name,
  role: 'sales' as const,
  mustChangePassword: false,
};
const context = { requestId: 'perf', ip: null, actorUserId: ba.id };

const dashboards = [
  ['overview, 7 days', () => overview(db, f7)],
  ['overview, 30 days', () => overview(db, f30)],
  ['breakdown by SKU, 30 days', () => breakdown(db, f30, 'sku')],
  ['breakdown by outlet, 30 days', () => breakdown(db, f30, 'outlet')],
  ['breakdown by BA, 30 days', () => breakdown(db, f30, 'ba')],
  ['breakdown by day, 30 days', () => breakdown(db, f30, 'day')],
  ['KPIs, one outlet, 30 days', () => kpis(db, { ...f30, outletId: outlet.id })],
  ['heatmap, 30 days', () => heatmap(db, f30)],
  ['promotion performance, 30 days', () => promoPerformance(db, f30)],
  ['stock matrix', () => stockMatrix(db)],
  ['restock suggestions', () => restockSuggestions(db, today)],
  ['anomalies', () => anomalies(db, now)],
  ['positions of BAs', () => positions(db, now)],
  ['live feed', () => feed(db, 20)],
  ['targets of every BA, this month', () => listTargets(db, month, now)],
  [
    'stock ledger of one SKU (page of 50)',
    () => ledgerOf(db, { outletId: outlet.id, productId: product.id, limit: 50 }),
  ],
] as const;

capturing = true;
for (const [, run] of dashboards) await run();
capturing = false;

const dashboardResults = [];
for (const [name, run] of dashboards) dashboardResults.push(await time(name, run));

// write paths: a sale priced by the real engine, and its void, timed apart
const saleTimes: number[] = [];
const voidTimes: number[] = [];
await selectOutlet(db, context, ba.id, outlet.id, new Date());
for (let i = 0; i < RUNS + 1; i += 1) {
  const at = new Date();
  const lines = [
    { productId: product.id, qty: 1 },
    ...(secondProduct ? [{ productId: secondProduct.id, qty: 2 }] : []),
    ...(thirdProduct ? [{ productId: thirdProduct.id, qty: 1 }] : []),
  ];
  const priced = await simulate(db, { outletId: outlet.id, at: at.toISOString(), lines });
  const started = performance.now();
  const result = await createSale(
    db,
    context,
    baUser,
    {
      clientUuid: crypto.randomUUID(),
      outletId: outlet.id,
      lines,
      clientGrandTotal: priced.grandTotal,
    },
    at,
  );
  const created = performance.now();
  await voidSale(db, context, baUser, result.sale.id, `uji beban ${i}`, new Date());
  const voided = performance.now();
  if (i > 0) {
    saleTimes.push(created - started);
    voidTimes.push(voided - created);
  }
}
const summarize = (name: string, samples: number[]) => ({
  name,
  p50: percentile(samples, 50),
  p95: percentile(samples, 95),
  max: Math.max(...samples),
});
const writes = [
  summarize('create a sale (3 lines, server pricing, ledger, receipt)', saleTimes),
  summarize('void that sale', voidTimes),
];

// plans of the heaviest captured statements
const heavy: Array<{ ms: number; query: string; plan: string }> = [];
const seen = new Set<string>();
for (const item of captured) {
  const text = item.query.trim();
  if (!/^select|^with/i.test(text) || seen.has(text)) continue;
  if (!/sales_order|stock_|promotions|users|outlets/i.test(text)) continue;
  seen.add(text);
  try {
    const rows = await sql.unsafe<Array<Record<string, string>>>(
      `explain (analyze, buffers) ${text}`,
      item.params as never[],
    );
    const plan = rows.map((r) => String(r['QUERY PLAN'])).join('\n');
    const total = /Execution Time: ([\d.]+) ms/.exec(plan);
    heavy.push({ ms: Number(total?.[1] ?? 0), query: text, plan });
  } catch {
    // statements that cannot be explained standalone are skipped
  }
}
heavy.sort((a, b) => b.ms - a.ms);

const counts = await sql<{ orders: string; lines: string; movements: string }[]>`
  select (select count(*) from sales_orders) as orders,
         (select count(*) from sales_order_lines) as lines,
         (select count(*) from stock_movements) as movements`;
const row = (r: { name: string; p50: number; p95: number; max: number }, budget: number) =>
  `| ${r.name} | ${r.p50.toFixed(0)} | ${r.p95.toFixed(0)} | ${r.max.toFixed(0)} | ${r.p95 <= budget ? 'ok' : 'OVER'} |`;

const report = [
  '# Performance',
  '',
  'Generated by `pnpm perf:report` against the load database built by `pnpm db:seed:load`.',
  '',
  `Dataset: ${counts[0]?.orders} sales, ${counts[0]?.lines} sale lines, ${counts[0]?.movements} stock movements,`,
  '8 outlets, 10 BAs, 31 SKUs, 90 days. Times are milliseconds for the service function, measured',
  `${RUNS} times after a warm up, on the development machine (Docker Desktop PostgreSQL 18).`,
  '',
  '## Dashboard queries (budget: p95 under 400 ms)',
  '',
  '| Query | p50 | p95 | max | Budget |',
  '|---|---|---|---|---|',
  ...dashboardResults.map((r) => row(r, 400)),
  '',
  '## Write path (budget: p95 under 200 ms)',
  '',
  '| Operation | p50 | p95 | max | Budget |',
  '|---|---|---|---|---|',
  ...writes.map((r) => row(r, 200)),
  '',
  '## Plans of the slowest statements',
  '',
  'EXPLAIN (ANALYZE, BUFFERS) of the ten slowest statements behind the numbers above.',
  '',
  ...heavy
    .slice(0, 10)
    .flatMap((h, index) => [
      `### ${index + 1}. ${h.ms.toFixed(1)} ms`,
      '',
      '```sql',
      h.query.replace(/\s+/g, ' ').slice(0, 600),
      '```',
      '',
      '```',
      h.plan,
      '```',
      '',
    ]),
].join('\n');

writeFileSync('docs/PERFORMANCE.md', `${report}\n`, 'utf8');
process.stdout.write(`${report.split('## Plans')[0]}\n`);
await sql.end({ timeout: 5 });
