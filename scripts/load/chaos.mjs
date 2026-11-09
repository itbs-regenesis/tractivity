// Chaos checks against the production image running in Docker with its resource limits, on the
// "tractivity_load" database of the development PostgreSQL (pnpm load:prepare). It stops and kills
// things on purpose, so it only touches containers named below.
//   node scripts/load/chaos.mjs
// Prints one PASS/FAIL line per check and writes the same to docs/reports/load/chaos.txt.
import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const DB_CONTAINER = 'tractivity-dev-db-1';
const APP = 'tractivity-chaos-app';
const PORT = 3300;
const BASE = `http://127.0.0.1:${PORT}`;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const IMAGE = process.env.CHAOS_IMAGE ?? 'tractivity:chaos';
const sessions = JSON.parse(readFileSync('.load/sessions.json', 'utf8'));
const results = [];

const sh = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8' });
const docker = (...args) => sh('docker', args);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const psql = (sql) =>
  execFileSync(
    'docker',
    ['exec', DB_CONTAINER, 'psql', '-U', 'postgres', '-d', 'tractivity_load', '-tA', '-c', sql],
    { encoding: 'utf8' },
  ).trim();

function record(ok, name, detail = '') {
  results.push({ ok, name, detail });
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}\n`);
}

async function call(path, { user = 'ba01', method = 'GET', body, timeout = 5000 } = {}) {
  try {
    const response = await fetch(`${BASE}${path}`, {
      method,
      signal: AbortSignal.timeout(timeout),
      headers: {
        cookie: `tractivity_session=${sessions[user]}`,
        origin: ORIGIN,
        'x-requested-with': 'tractivity',
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // a page, not JSON
    }
    return { status: response.status, text, json };
  } catch (error) {
    return { status: 0, text: String(error), json: null };
  }
}

async function waitFor(check, seconds, label) {
  const started = Date.now();
  while (Date.now() - started < seconds * 1000) {
    if (await check()) return (Date.now() - started) / 1000;
    await sleep(500);
  }
  throw new Error(`timed out waiting for ${label}`);
}

function startApp() {
  docker('rm', '-f', APP);
  const run = docker(
    'run',
    '-d',
    '--name',
    APP,
    '--memory',
    '640m',
    '--cpus',
    '1.5',
    '--pids-limit',
    '256',
    '--init',
    '-p',
    `127.0.0.1:${PORT}:3000`,
    '-e',
    `APP_URL=${ORIGIN}`,
    '-e',
    'APP_SECRET=load-test-secret-not-for-real-use-0123456789abcdef',
    '-e',
    'DATABASE_URL=postgres://tractivity_app:tractivity_app_dev@host.docker.internal:5432/tractivity_load',
    '-e',
    'TRUSTED_PROXY=none',
    '-e',
    'RUNTIME_STATS=on',
    '-e',
    'ANOMALY_JOB=off',
    '-e',
    'NODE_OPTIONS=--max-old-space-size=384',
    IMAGE,
  );
  if (run.status !== 0) throw new Error(`docker run failed: ${run.stderr}`);
}

const today = async () => (await call('/api/v1/today')).json;

async function main() {
  startApp();
  await waitFor(async () => (await call('/api/ready')).status === 200, 60, 'the app to be ready');
  record(true, 'the image starts with 640 MB, 1.5 CPU and tini, and becomes ready');

  // make sure ba01 has an open day today
  let t = await today();
  if (!t.shift) {
    const outlet = t.outlets.find((o) => !o.takenByOther);
    await call('/api/v1/shifts/open', {
      method: 'POST',
      user: 'ba01',
      body: {
        clientUuid: randomUUID(),
        outletId: outlet.id,
        counts: t.catalogue.map((p) => ({ productId: p.id, qty: 500 })),
      },
    });
    t = await today();
  }
  const product = t.catalogue[0].id;
  const sale = (clientUuid) => ({ clientUuid, items: [{ productId: product, qty: 1 }] });

  // ---- 1. the database goes away under traffic -----------------------------------------------
  const before = await call('/api/v1/sales', { method: 'POST', body: sale(randomUUID()) });
  record(
    before.status === 201,
    'a sale is recorded while everything is up',
    `status ${before.status}`,
  );

  docker('stop', '-t', '2', DB_CONTAINER);
  await sleep(1500);
  const health = await call('/api/health');
  record(
    health.status === 200 && health.json?.status === 'ok',
    'liveness stays up without the database',
    `status ${health.status}`,
  );
  const ready = await call('/api/ready');
  record(
    ready.status === 503 && ready.json?.checks?.database === 'unreachable',
    'readiness turns to "not ready"',
    `status ${ready.status}`,
  );

  const apiDown = await call('/api/v1/today');
  const leaked = /postgres|ECONNREFUSED|stack|at .*\(|node_modules|SELECT |drizzle/i.test(
    apiDown.text,
  );
  record(
    apiDown.status === 503 &&
      /Layanan sedang tidak bisa dijangkau/.test(apiDown.json?.message ?? '') &&
      !leaked,
    'the API answers 503 with a message in Indonesian and no internals',
    `status ${apiDown.status}, message "${apiDown.json?.message ?? apiDown.text.slice(0, 80)}"`,
  );
  const saleDown = await call('/api/v1/sales', { method: 'POST', body: sale(randomUUID()) });
  record(
    saleDown.status >= 500 &&
      saleDown.status < 600 &&
      !/postgres|ECONNREFUSED/i.test(saleDown.text),
    'a sale during the outage fails cleanly (the app queues it on the device)',
    `status ${saleDown.status}`,
  );
  const page = await fetch(`${BASE}/ba`, {
    headers: { cookie: `tractivity_session=${sessions.ba01}` },
    redirect: 'manual',
  }).catch(() => null);
  const pageText = page ? await page.text() : '';
  record(
    Boolean(page) && !/ECONNREFUSED|postgres:\/\/|\bat \S+ \(/.test(pageText),
    'a page during the outage shows no stack or connection string',
    `status ${page?.status}`,
  );

  docker('start', DB_CONTAINER);
  const recovered = await waitFor(
    async () => (await call('/api/ready')).status === 200,
    90,
    'the app to recover',
  );
  record(
    true,
    'the app recovers by itself when the database is back, no restart',
    `${recovered.toFixed(1)} s`,
  );
  const after = await call('/api/v1/sales', { method: 'POST', body: sale(randomUUID()) });
  record(after.status === 201, 'a sale is recorded again right after', `status ${after.status}`);

  // ---- 2. the app is killed while sales are coming in ----------------------------------------
  const ids = Array.from({ length: 40 }, () => randomUUID());
  const sending = (async () => {
    const answered = [];
    for (const id of ids) {
      const r = await call('/api/v1/sales', { method: 'POST', body: sale(id), timeout: 3000 });
      answered.push({ id, status: r.status });
      await sleep(40);
    }
    return answered;
  })();
  await sleep(500);
  docker('kill', '-s', 'KILL', APP); // no warning at all, like a power cut to the container
  const answered = await sending;
  docker('start', APP);
  await waitFor(async () => (await call('/api/ready')).status === 200, 60, 'the app to come back');

  // the device queue sends everything again that it did not hear back for, with the same ids
  for (const a of answered) {
    const r = await call('/api/v1/sales', { method: 'POST', body: sale(a.id) });
    if (r.status !== 201 && r.status !== 200)
      record(false, 'a resent sale was refused', `${a.id} ${r.status}`);
  }
  const quoted = ids.map((i) => `'${i}'`).join(',');
  const duplicates = psql(
    `select count(*) from (select client_uuid from sales where client_uuid in (${quoted}) group by 1 having count(*) > 1) d`,
  );
  const recorded = psql(
    `select count(distinct client_uuid) from sales where client_uuid in (${quoted})`,
  );
  record(
    duplicates === '0' && recorded === String(ids.length),
    'after a hard kill and a resend every sale exists exactly once',
    `${recorded} of ${ids.length}, ${duplicates} doubled`,
  );

  const half = psql(
    `select count(*) from sales s where not exists (select 1 from sale_items i where i.sale_id = s.id)`,
  );
  record(
    half === '0',
    'no half written sale (a sale without items) after the kill',
    `${half} found`,
  );
  const halfDay = psql(
    `select count(*) from shifts s where s.status = 'OPEN' and not exists (select 1 from stock_counts c where c.shift_id = s.id and c.kind = 'BUKA')`,
  );
  record(halfDay === '0', 'no work day without its opening count', `${halfDay} found`);

  // ---- 3. a clean stop finishes what it is doing ---------------------------------------------
  // four downloads of a year take over a second each: they are being served when the stop arrives
  const range = 'from=2026-01-01&to=2026-10-29&format=xlsx';
  const inFlight = Array.from({ length: 4 }, () =>
    call(`/api/v1/exports/log-penjualan?${range}`, { user: 'manager1', timeout: 30000 }),
  );
  await sleep(350);
  // The signal is sent with `docker kill -s TERM`, which is what `docker stop` sends first. On Docker
  // Desktop (Windows) `docker stop` makes the published port drop connections that are still being
  // served, which says nothing about the app; on a Linux server the front door is on the Docker
  // network and is not affected.
  const stopStarted = Date.now();
  docker('kill', '-s', 'TERM', APP);
  const finished = await Promise.all(inFlight);
  let exit = '';
  for (let i = 0; i < 40; i++) {
    const state = docker(
      'inspect',
      '-f',
      '{{.State.Running}} {{.State.ExitCode}}',
      APP,
    ).stdout.trim();
    if (state.startsWith('false')) {
      exit = state.split(' ')[1] ?? '';
      break;
    }
    await sleep(500);
  }
  const stopSeconds = (Date.now() - stopStarted) / 1000;
  const answered200 = finished.filter((r) => r.status === 200).length;
  record(
    answered200 === 4 && exit === '143' && stopSeconds < 15,
    'SIGTERM: the requests being served finish, then the app exits by itself',
    `${stopSeconds.toFixed(1)} s, exit code ${exit || 'still running'}, ${answered200} of 4 downloads completed`,
  );
  const afterStop = await call('/api/health', { timeout: 1500 });
  record(
    afterStop.status === 0,
    'and the stopped app takes no new connection',
    `status ${afterStop.status}`,
  );

  // ---- 4. a clock that is wrong on the device ------------------------------------------------
  docker('start', APP);
  await waitFor(async () => (await call('/api/ready')).status === 200, 60, 'the app to come back');
  const wrong = [
    ['two hours ahead', new Date(Date.now() + 2 * 3_600_000).toISOString()],
    ['three days ago', new Date(Date.now() - 3 * 86_400_000).toISOString()],
  ];
  for (const [name, clientTime] of wrong) {
    const id = randomUUID();
    const r = await call('/api/v1/sales', { method: 'POST', body: { ...sale(id), clientTime } });
    const row = psql(
      `select to_char(business_date, 'YYYY-MM-DD') || ' ' || to_char(server_time at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI') from sales where client_uuid = '${id}'`,
    );
    const serverNow = new Date().toISOString().slice(0, 13);
    record(
      r.status === 201 && row.includes(serverNow.slice(0, 10)),
      `a device clock ${name}: the server still decides the time and the day`,
      `status ${r.status}, stored "${row}"`,
    );
  }

  // ---- 5. a double tap, many times ------------------------------------------------------------
  const tapId = randomUUID();
  const taps = await Promise.all(
    Array.from({ length: 12 }, () => call('/api/v1/sales', { method: 'POST', body: sale(tapId) })),
  );
  const rows = psql(`select count(*) from sales where client_uuid = '${tapId}'`);
  record(
    rows === '1' && taps.every((r) => r.status === 201 || r.status === 200),
    'twelve taps at once record one sale',
    `${rows} stored`,
  );
}

try {
  await main();
} catch (error) {
  record(false, 'the chaos run itself', String(error));
} finally {
  docker('rm', '-f', APP);
  docker('start', DB_CONTAINER);
  const lines = results.map(
    (r) => `${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`,
  );
  writeFileSync('docs/reports/load/chaos.txt', `${lines.join('\n')}\n`);
  if (results.some((r) => !r.ok)) process.exit(1);
}
