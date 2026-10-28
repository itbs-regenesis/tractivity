import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from '@playwright/test';
import { accountsFor } from '../e2e/accounts';
import { ensureDayOpen, signInAs } from '../e2e/auth-helpers';
import { ORIGIN } from '../e2e/env';

// Lists every element that stays in place while scrolling (position sticky or fixed) on each page
// at phone size, with its height, and the share of the screen they cover together.
const OUT = process.env.METRICS_DIR ?? 'docs/revisi-1';
const LABEL = process.env.METRICS_LABEL ?? 'baseline';
const a = accountsFor('desktop');

const PAGES: Array<{ name: string; account: string; path: string; day?: boolean }> = [
  { name: 'ba-hari-ini', account: a.baView, path: '/ba', day: true },
  { name: 'ba-jual', account: a.baView, path: '/ba/jual', day: true },
  { name: 'ba-performa', account: a.baView, path: '/ba/performa', day: true },
  { name: 'ba-riwayat', account: a.baView, path: '/ba/riwayat', day: true },
  { name: 'ba-stok-awal', account: a.baCount, path: '/ba/mulai' },
  { name: 'dasbor-ringkasan', account: a.manager, path: '/dasbor' },
  { name: 'dasbor-capaian', account: a.manager, path: '/dasbor/capaian' },
  { name: 'dasbor-penjualan', account: a.manager, path: '/dasbor/penjualan' },
  { name: 'dasbor-perhatian', account: a.manager, path: '/dasbor/perhatian' },
  { name: 'dasbor-verifikasi', account: a.manager, path: '/dasbor/verifikasi' },
];

test('sticky and fixed elements at 390x844', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    baseURL: ORIGIN,
  });
  const rows: Array<Record<string, unknown>> = [];
  for (const p of PAGES) {
    await context.clearCookies();
    await signInAs(context, p.account);
    const page = await context.newPage();
    if (p.day) await ensureDayOpen(page.request);
    await page.goto(p.path, { waitUntil: 'networkidle' });
    if (p.name === 'ba-stok-awal') {
      await page.getByRole('radio').first().check();
      await page.getByRole('button', { name: 'Hitung stok awal' }).click();
    }
    await page.waitForTimeout(500);
    const found = await page.evaluate(() => {
      const out: Array<{ what: string; position: string; height: number; top: number }> = [];
      for (const el of document.querySelectorAll('body *')) {
        const style = getComputedStyle(el);
        if (style.position !== 'sticky' && style.position !== 'fixed') continue;
        const box = el.getBoundingClientRect();
        if (box.height === 0 || box.width === 0) continue;
        out.push({
          what: `${el.tagName.toLowerCase()}.${String(el.className).split(' ').slice(0, 3).join('.')}`,
          position: style.position,
          height: Math.round(box.height),
          top: Math.round(box.top),
        });
      }
      return out;
    });
    const total = found.reduce((s, f) => s + f.height, 0);
    rows.push({
      page: p.name,
      elements: found,
      totalHeight: total,
      share: Math.round((total / 844) * 100),
    });
    await page.close();
  }
  mkdirSync(OUT, { recursive: true });
  writeFileSync(path.join(OUT, `${LABEL}-sticky.json`), `${JSON.stringify(rows, null, 2)}\n`);
  process.stdout.write(`${`STICKY ${rows.map((r) => `${r.page}=${r.share}%`).join(' ')}`}
`);
});
