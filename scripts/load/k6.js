// k6 load test for the app at the scale it has: about 13 people. Runs in Docker, nothing is sent
// anywhere but the server under test:
//   pnpm load:prepare
//   (start the app on the "tractivity_load" database, see docs/TESTING.md)
//   docker run --rm -v "$PWD:/work" -e SCENARIO=normal -e BASE_URL=http://host.docker.internal:3200 \
//     grafana/k6 run /work/scripts/load/k6.js
// SCENARIO: normal (10 BAs recording sales, 3 dashboards polling every 15 s), peak (five times that),
// spike (a sudden jump to 10 times), soak (normal for SOAK_MINUTES, default 30).
// The think time between two sales of one BA is THINK seconds (default 10: about twenty times
// faster than a real BA, on purpose).
import { check, sleep } from 'k6';
import http from 'k6/http';
import { Counter, Trend } from 'k6/metrics';

const BASE = __ENV.BASE_URL || 'http://host.docker.internal:3200';
const SCENARIO = __ENV.SCENARIO || 'normal';
const THINK = Number(__ENV.THINK || 10);
const SESSIONS = JSON.parse(open('/work/.load/sessions.json'));
const BAS = Array.from({ length: 10 }, (_, i) => `ba${String(i + 1).padStart(2, '0')}`);
const STAFF = ['manager1', 'manager2', 'spv1'];

const limited = new Counter('rate_limited_429');
const exportTime = new Trend('export_duration', true);

const scale = { normal: 1, peak: 5, spike: 10, soak: 1 }[SCENARIO] ?? 1;
const soakMinutes = Number(__ENV.SOAK_MINUTES || 30);

function stages(peak) {
  if (SCENARIO === 'spike') {
    return [
      { duration: '30s', target: peak },
      { duration: '10s', target: peak * 10 },
      { duration: '60s', target: peak * 10 },
      { duration: '10s', target: peak },
      { duration: '60s', target: peak },
    ];
  }
  if (SCENARIO === 'soak') return [{ duration: `${soakMinutes}m`, target: peak }];
  return [
    { duration: '20s', target: peak },
    { duration: __ENV.SHORT ? '30s' : '4m', target: peak },
  ];
}

export const options = {
  scenarios: {
    bas: {
      executor: 'ramping-vus',
      exec: 'ba',
      startVUs: 0,
      stages: stages(BAS.length * (SCENARIO === 'spike' ? 1 : scale)),
      gracefulRampDown: '5s',
    },
    dashboards: {
      executor: 'ramping-vus',
      exec: 'dashboard',
      startVUs: 0,
      stages: stages(STAFF.length * (SCENARIO === 'spike' ? 1 : scale)),
      gracefulRampDown: '5s',
    },
  },
  thresholds: {
    // targets from the brief: BA write 300 ms, Today 300 ms, dashboards 800 ms, exports 5 s (p95)
    'http_req_duration{name:sale}': ['p(95)<300'],
    'http_req_duration{name:today}': ['p(95)<300'],
    'http_req_duration{kind:dashboard}': ['p(95)<800'],
    export_duration: ['p(95)<5000'],
    // a refusal for going too fast (429) is not a failure of the server, anything else is
    'http_req_failed{kind:core}': ['rate<0.01'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

function uuid() {
  const hex = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) out += '-';
    else if (i === 14) out += '4';
    else if (i === 19) out += hex[8 + Math.floor(Math.random() * 4)];
    else out += hex[Math.floor(Math.random() * 16)];
  }
  return out;
}

const headersFor = (user, json) => ({
  Cookie: `tractivity_session=${SESSIONS[user]}`,
  Origin: BASE,
  'X-Requested-With': 'tractivity',
  ...(json ? { 'Content-Type': 'application/json' } : {}),
});

function get(user, path, name, kind) {
  const res = http.get(`${BASE}/api/v1${path}`, {
    headers: headersFor(user, false),
    tags: { name, kind },
    responseCallback: http.expectedStatuses(200, 429),
  });
  if (res.status === 429) limited.add(1);
  return res;
}

export function setup() {
  // every BA has an open work day today, started the way the app does it
  const days = {};
  for (const user of BAS) {
    const today = get(user, '/today', 'setup', 'setup');
    const body = today.json();
    if (!body.shift) {
      const counts = body.catalogue.map((p) => ({ productId: p.id, qty: 400 }));
      const outlet = body.outlets.find((o) => !o.takenByOther);
      const opened = http.post(
        `${BASE}/api/v1/shifts/open`,
        JSON.stringify({ clientUuid: uuid(), outletId: outlet.id, counts }),
        { headers: headersFor(user, true), tags: { name: 'open', kind: 'setup' } },
      );
      check(opened, { 'work day opened': (r) => r.status === 200 || r.status === 201 });
      if (opened.status >= 300)
        console.error(`open day for ${user}: ${opened.status} ${opened.body}`);
    }
    days[user] = body.catalogue.map((p) => p.id);
  }
  return { days };
}

export function ba(data) {
  const user = BAS[(__VU - 1) % BAS.length];
  const products = data.days[user];
  const n = 1 + Math.floor(Math.random() * 3);
  const items = Array.from({ length: n }, () => ({
    productId: products[Math.floor(Math.random() * products.length)],
    qty: 1 + Math.floor(Math.random() * 3),
  }));
  const sale = http.post(
    `${BASE}/api/v1/sales`,
    JSON.stringify({
      clientUuid: uuid(),
      items: items.filter((it, i) => items.findIndex((x) => x.productId === it.productId) === i),
    }),
    {
      headers: headersFor(user, true),
      tags: { name: 'sale', kind: 'core' },
      responseCallback: http.expectedStatuses(201, 429),
    },
  );
  if (sale.status === 429) limited.add(1);
  check(sale, { 'sale recorded': (r) => r.status === 201 || r.status === 429 });
  if (sale.status !== 201 && sale.status !== 429 && __ITER < 2) {
    console.error(`sale by ${user}: ${sale.status} ${sale.body}`);
  }
  // the Today screen after each sale, as the app does
  get(user, '/today', 'today', 'core');
  if (Math.random() < 0.1) get(user, '/performance', 'performance', 'core');
  sleep(THINK * (0.5 + Math.random()));
}

export function dashboard() {
  const user = STAFF[(__VU - 1) % STAFF.length];
  const to = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
  const range = `from=${from}&to=${to}`;
  // a page load: the overview and what goes with it
  get(user, `/analytics/overview?${range}`, 'overview', 'dashboard');
  get(user, `/analytics/ba-ranking?${range}`, 'ba-ranking', 'dashboard');
  get(user, `/analytics/trend?${range}&grain=day`, 'trend', 'dashboard');
  get(user, `/attainment?period=MONTHLY&date=${to}`, 'attainment', 'dashboard');
  // then it polls the live panel every 15 seconds for a minute
  for (let i = 0; i < 4; i++) {
    get(user, '/analytics/live', 'live', 'dashboard');
    sleep(15 * (0.85 + Math.random() * 0.3));
  }
  if (Math.random() < 0.3) {
    const exported = http.get(`${BASE}/api/v1/exports/log-penjualan?${range}&format=xlsx`, {
      headers: headersFor(user, false),
      tags: { name: 'export', kind: 'export' },
      responseCallback: http.expectedStatuses(200, 429),
    });
    if (exported.status === 200) exportTime.add(exported.timings.duration);
    else limited.add(1);
  }
}
