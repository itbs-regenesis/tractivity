import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Browser, CDPSession, Page } from '@playwright/test';
import { test } from '@playwright/test';
import { accountsFor } from '../e2e/accounts';
import { ensureDayOpen, signInAs } from '../e2e/auth-helpers';
import { ORIGIN } from '../e2e/env';

// Performance numbers for the BA screens (phone, CPU slowed down) and the dashboard (tablet
// landscape, CPU slowed down): JavaScript transferred, load time, LCP, CLS, long tasks and the
// slowest interaction while moving between pages. METRICS_LABEL names the output file.
const LABEL = process.env.METRICS_LABEL ?? 'baseline';
const OUT = process.env.METRICS_DIR ?? 'docs/revisi-1';
const THROTTLE = Number(process.env.CPU_THROTTLE ?? 4);
// NETWORK=slow3g (about 400 kbit/s, 400 ms), fast3g (1.6 Mbit/s, 150 ms) or slow4g (4 Mbit/s, 100 ms)
// slows the network as well. Left out, the network is the local one.
const NETWORKS: Record<string, { down: number; up: number; latency: number }> = {
  slow3g: { down: 50_000, up: 25_000, latency: 400 },
  fast3g: { down: 200_000, up: 94_000, latency: 150 },
  slow4g: { down: 500_000, up: 375_000, latency: 100 },
};
const NETWORK = process.env.NETWORK ? NETWORKS[process.env.NETWORK] : undefined;
const a = accountsFor('desktop');

type Probe = {
  longTasks: Array<{ start: number; duration: number }>;
  lcp: number;
  cls: number;
  events: Array<{ name: string; duration: number; interactionId: number }>;
};

const INIT = `
  window.__probe = { longTasks: [], lcp: 0, cls: 0, events: [] };
  const watch = (type, extra, fn) => {
    try {
      new PerformanceObserver((list) => list.getEntries().forEach(fn)).observe({ type, buffered: true, ...extra });
    } catch (e) {}
  };
  watch('longtask', {}, (e) => window.__probe.longTasks.push({ start: e.startTime, duration: e.duration }));
  watch('largest-contentful-paint', {}, (e) => { window.__probe.lcp = e.startTime; });
  watch('layout-shift', {}, (e) => { if (!e.hadRecentInput) window.__probe.cls += e.value; });
  watch('event', { durationThreshold: 16 }, (e) => window.__probe.events.push({ name: e.name, duration: e.duration, interactionId: e.interactionId || 0 }));
`;

const probe = (page: Page): Promise<Probe> =>
  page.evaluate(() => (window as unknown as { __probe: Probe }).__probe);

const round = (n: number) => Math.round(n * 10) / 10;

type Opts = { width: number; height: number; mobile: boolean };
type Step = { label: string; click: string; heading: RegExp };

async function scenario(
  name: string,
  browser: Browser,
  opts: Opts,
  account: string,
  prepare: (page: Page) => Promise<void>,
  start: string,
  startHeading: RegExp,
  steps: Step[],
) {
  const context = await browser.newContext({
    viewport: { width: opts.width, height: opts.height },
    isMobile: opts.mobile,
    hasTouch: opts.mobile,
    serviceWorkers: 'block',
    baseURL: ORIGIN,
    locale: 'id-ID',
    timezoneId: 'Asia/Jakarta',
  });
  const page = await context.newPage();
  await page.addInitScript(INIT);
  const cdp: CDPSession = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  const kinds = new Map<string, string>();
  const bytes = { script: 0, all: 0 };
  cdp.on('Network.responseReceived', (e) => kinds.set(e.requestId, e.type));
  cdp.on('Network.loadingFinished', (e) => {
    bytes.all += e.encodedDataLength;
    if (kinds.get(e.requestId) === 'Script') bytes.script += e.encodedDataLength;
  });

  await signInAs(context, account);
  await prepare(page); // before the slowdown: this is set up, not measured
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  if (NETWORK) {
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      downloadThroughput: NETWORK.down,
      uploadThroughput: NETWORK.up,
      latency: NETWORK.latency,
    });
  }
  bytes.script = 0;
  bytes.all = 0;

  const t0 = Date.now();
  await page.goto(start, { waitUntil: 'load' });
  const loadMs = Date.now() - t0;
  const scriptAtLoad = bytes.script;
  await page.getByRole('heading', { level: 1, name: startHeading }).waitFor();
  const headingMs = Date.now() - t0;
  await page.waitForLoadState('networkidle');
  const first = await probe(page);
  const result: Record<string, unknown> = {
    scenario: name,
    viewport: `${opts.width}x${opts.height}`,
    cpuThrottle: THROTTLE,
    network: process.env.NETWORK ?? 'local',
    jsBytesAtLoad: scriptAtLoad,
    jsBytesAtIdle: bytes.script,
    transferredBytesAtIdle: bytes.all,
    loadEventMs: loadMs,
    headingVisibleMs: headingMs,
    lcpMs: round(first.lcp),
    cls: Math.round(first.cls * 1000) / 1000,
    longTasksOnLoad: first.longTasks.length,
    longTaskMsOnLoad: round(first.longTasks.reduce((s, t) => s + t.duration, 0)),
    maxLongTaskMsOnLoad: round(Math.max(0, ...first.longTasks.map((t) => t.duration))),
  };

  const nav: Array<Record<string, unknown>> = [];
  let seen = first.longTasks.length;
  for (const step of steps) {
    const before = Date.now();
    await page.getByRole('link', { name: step.click, exact: true }).first().click();
    await page.getByRole('heading', { level: 1, name: step.heading }).waitFor({ timeout: 30_000 });
    const ms = Date.now() - before;
    await page.waitForTimeout(600);
    const p = await probe(page);
    const tasks = p.longTasks.slice(seen);
    seen = p.longTasks.length;
    nav.push({
      step: step.label,
      toHeadingMs: ms,
      longTasks: tasks.length,
      longTaskMs: round(tasks.reduce((s, t) => s + t.duration, 0)),
      maxLongTaskMs: round(Math.max(0, ...tasks.map((t) => t.duration))),
    });
  }
  const final = await probe(page);
  const interactions = final.events.filter((e) => e.interactionId > 0).map((e) => e.duration);
  result.navigation = nav;
  // INP is close to the slowest interaction when there are only a few
  result.inpMs = round(Math.max(0, ...interactions));
  result.interactionsSeen = interactions.length;
  result.totalLongTasks = final.longTasks.length;
  await context.close();
  return result;
}

test('performance numbers', async ({ browser }) => {
  const ba = await scenario(
    'BA (telepon)',
    browser,
    { width: 390, height: 844, mobile: true },
    a.baView,
    (page) => ensureDayOpen(page.request),
    '/ba',
    /Halo/,
    [
      // the sale screen opens with the question about the customer (D99)
      { label: 'Jual', click: 'Jual', heading: /Siapa pelanggannya|Catat penjualan/ },
      { label: 'Performa', click: 'Performa', heading: /Performa saya/ },
      { label: 'Riwayat', click: 'Riwayat', heading: /Riwayat/ },
      { label: 'Akun', click: 'Akun', heading: /Akun/ },
      { label: 'Hari Ini', click: 'Hari Ini', heading: /Halo/ },
    ],
  );
  const dash = await scenario(
    'Dasbor (tablet lanskap)',
    browser,
    { width: 1280, height: 800, mobile: false },
    a.manager,
    async () => undefined,
    '/dasbor',
    /Ringkasan/,
    [
      { label: 'Capaian', click: 'Capaian', heading: /Capaian/ },
      { label: 'Penjualan', click: 'Penjualan', heading: /Penjualan/ },
      { label: 'Perlu dilihat', click: 'Perlu dilihat', heading: /Perlu dilihat/ },
      { label: 'Ringkasan', click: 'Ringkasan', heading: /Ringkasan/ },
    ],
  );
  mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `${LABEL}-metrics.json`);
  const body = { label: LABEL, at: new Date().toISOString(), cpuThrottle: THROTTLE, ba, dash };
  writeFileSync(file, `${JSON.stringify(body, null, 2)}\n`);
  process.stdout.write(`${`PERF ${JSON.stringify({ ba, dash })}`}
`);
});
