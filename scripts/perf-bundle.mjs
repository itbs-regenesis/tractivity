// Measures the JavaScript a cold visitor downloads per route (compressed bytes on the wire).
// Starts the production standalone server itself. Run `pnpm build` first.
//   pnpm perf:bundle
// Budget (prompt section 11): BA routes under 200 KB gzip of initial JS.
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';

const PORT = 3101;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const BUDGET_KB = 200;
const ROUTES = ['/', '/ba', '/spv'];

const server = spawn(process.execPath, ['scripts/start-standalone.mjs'], {
  stdio: 'ignore',
  env: {
    ...process.env,
    PORT: String(PORT),
    APP_URL: ORIGIN,
    DATABASE_URL: 'postgres://uriage_app:uriage_app_dev@127.0.0.1:5432/uriage',
    LOG_LEVEL: 'silent',
  },
});

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      if ((await fetch(`${ORIGIN}/api/health`)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('server did not start');
}

async function measure(browser, route) {
  // A fresh context per route means an empty cache; workers are blocked so only the network counts.
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  const client = await context.newCDPSession(page);
  await client.send('Network.enable');

  const requests = new Map();
  client.on('Network.responseReceived', (event) => {
    requests.set(event.requestId, { type: event.type, url: event.response.url, bytes: 0 });
  });
  client.on('Network.loadingFinished', (event) => {
    const entry = requests.get(event.requestId);
    if (entry) entry.bytes = event.encodedDataLength;
  });

  await page.goto(`${ORIGIN}${route}`, { waitUntil: 'networkidle' });
  await context.close();

  const scripts = [...requests.values()].filter((r) => r.type === 'Script');
  const bytes = scripts.reduce((sum, r) => sum + r.bytes, 0);
  return { route, files: scripts.length, kb: bytes / 1024, scripts };
}

let failed = false;
try {
  await waitForServer();
  const browser = await chromium.launch();
  process.stdout.write(`route      files   JS (gzip KB)   budget ${BUDGET_KB} KB\n`);
  for (const route of ROUTES) {
    const { files, kb, scripts } = await measure(browser, route);
    const over = route.startsWith('/ba') && kb > BUDGET_KB;
    if (over) failed = true;
    process.stdout.write(
      `${route.padEnd(10)} ${String(files).padStart(5)}   ${kb.toFixed(1).padStart(12)}   ${over ? 'OVER' : 'ok'}\n`,
    );
    if (process.argv.includes('--files')) {
      for (const script of [...scripts].sort((a, b) => b.bytes - a.bytes)) {
        const name = new URL(script.url).pathname.split('/').pop();
        process.stdout.write(`    ${(script.bytes / 1024).toFixed(1).padStart(7)} KB  ${name}\n`);
      }
    }
  }
  await browser.close();
} finally {
  server.kill();
}
process.exit(failed ? 1 : 0);
