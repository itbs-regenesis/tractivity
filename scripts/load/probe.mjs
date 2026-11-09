// Times the main endpoints one after another (no concurrency) against a running server, so slow
// queries show up before a load test. Needs the sessions from `pnpm load:prepare`.
//   node scripts/load/probe.mjs [http://127.0.0.1:3200] [rounds]
import { readFileSync, writeFileSync } from 'node:fs';

const base = process.argv[2] ?? 'http://127.0.0.1:3200';
const rounds = Number(process.argv[3] ?? 15);
const sessions = JSON.parse(readFileSync('.load/sessions.json', 'utf8'));
const to = new Date().toISOString().slice(0, 10);
const from = new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10);
const year = new Date(Date.now() - 364 * 86_400_000).toISOString().slice(0, 10);
const range = `from=${from}&to=${to}`;
const wide = `from=${year}&to=${to}`;

const calls = [
  ['today (BA)', 'ba01', '/today'],
  ['performance (BA)', 'ba01', '/performance'],
  ['history (BA)', 'ba01', '/history'],
  ['live', 'manager1', '/analytics/live'],
  ['overview 30 days', 'manager1', `/analytics/overview?${range}`],
  ['overview 1 year', 'manager1', `/analytics/overview?${wide}`],
  ['ba-ranking 30 days', 'manager1', `/analytics/ba-ranking?${range}`],
  ['ba-ranking 1 year', 'manager1', `/analytics/ba-ranking?${wide}`],
  ['outlet-ranking 1 year', 'manager1', `/analytics/outlet-ranking?${wide}`],
  ['region-ranking 1 year', 'manager1', `/analytics/region-ranking?${wide}`],
  ['product-ranking 1 year', 'manager1', `/analytics/product-ranking?${wide}`],
  ['trend 1 year', 'manager1', `/analytics/trend?${wide}&grain=week`],
  ['monthly-average 1 year', 'manager1', `/analytics/monthly-average?${wide}`],
  ['attainment month', 'manager1', `/attainment?period=MONTHLY&date=${to}`],
  ['attainment range', 'manager1', `/attainment?period=RANGE&date=${year}&rangeEnd=${to}`],
  ['anomalies', 'manager1', '/anomalies'],
  ['sales list (staff)', 'manager1', `/sales?${range}&limit=100`],
  ['shifts list', 'manager1', `/shifts?${range}`],
  ['export sales log 30 days', 'manager1', `/exports/log-penjualan?${range}&format=csv`],
  ['export sales log 1 year', 'manager1', `/exports/log-penjualan?${wide}&format=csv`],
  ['export sales log 1 year (xlsx)', 'manager1', `/exports/log-penjualan?${wide}&format=xlsx`],
];

const percentile = (sorted, p) =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
const rows = [];
for (const [name, user, path] of calls) {
  const times = [];
  let status = 0;
  const many = name.startsWith('export') ? Math.min(rounds, 6) : rounds;
  for (let i = 0; i < many; i++) {
    const started = performance.now();
    const response = await fetch(`${base}/api/v1${path}`, {
      headers: { cookie: `tractivity_session=${sessions[user]}`, 'x-requested-with': 'tractivity' },
    });
    await response.arrayBuffer();
    times.push(performance.now() - started);
    status = response.status;
    // the allowance for downloads is 8 a minute: wait it out rather than measure refusals
    if (response.status === 429) await new Promise((r) => setTimeout(r, 8000));
  }
  times.sort((a, b) => a - b);
  rows.push({
    name,
    status,
    p50: Math.round(percentile(times, 0.5)),
    p95: Math.round(percentile(times, 0.95)),
    max: Math.round(times.at(-1)),
  });
}
const width = Math.max(...rows.map((r) => r.name.length));
for (const r of rows) {
  process.stdout.write(
    `${r.name.padEnd(width)}  ${r.status}  p50 ${String(r.p50).padStart(5)} ms  p95 ${String(r.p95).padStart(5)} ms  max ${String(r.max).padStart(5)} ms\n`,
  );
}
if (process.argv[4]) writeFileSync(process.argv[4], JSON.stringify(rows, null, 2));
