import type { Page } from '@playwright/test';
import { startAs } from './auth-helpers';
import { expect, test } from './fixtures';

// Revision 8, R11: every table is readable. For each page that has a table, at 1366x768,
// 1920x1080 and 820x1180 (tablet), with the long store names of the real data:
//  - no word is split across lines (the owner saw "Uji Siste m Toko C" one letter a line);
//  - no cell is cut off or spills out of its box;
//  - the first column is wide enough (14 rem at least on a laptop or tablet);
//  - no row is absurdly tall;
//  - nothing is allowed to break a word anywhere (overflow-wrap: anywhere, word-break: break-all).
// Run with TABLE_SHOTS=1 to also save a picture of each table under docs/launch/screenshots/.

const SIZES = [
  { name: '1366x768', width: 1366, height: 768 },
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '820x1180', width: 820, height: 1180 },
];

type Entry = { path: string; slug: string; tabs?: string[] };
const PAGES: Entry[] = [
  // the page of the owner's first report, with its "Per toko" table
  { path: '/dasbor/stok-realtime', slug: 'stok-realtime-per-toko' },
  { path: '/dasbor/stok-toko', slug: 'stok-toko' },
  { path: '/dasbor/penjualan', slug: 'penjualan' },
  { path: '/dasbor/capaian', slug: 'capaian' },
  { path: '/dasbor/traffic', slug: 'traffic' },
  { path: '/dasbor/scorecard', slug: 'scorecard' },
  { path: '/dasbor/kunjungan', slug: 'kunjungan' },
  { path: '/dasbor/perhatian', slug: 'perhatian' },
  { path: '/dasbor/verifikasi', slug: 'verifikasi' },
  { path: '/dasbor/kpi', slug: 'kpi' },
  { path: '/dasbor/hari-libur', slug: 'hari-libur' },
  { path: '/dasbor/master', slug: 'master' },
  { path: '/dasbor/pengguna', slug: 'pengguna' },
  { path: '/dasbor/audit', slug: 'audit' },
  { path: '/dasbor/klasifikasi-manual', slug: 'klasifikasi-manual' },
  {
    path: '/dasbor/klasifikasi',
    slug: 'klasifikasi',
    tabs: ['Hasil', 'Variabel', 'Kelas dan aturan', 'Nilai manual'],
  },
];

type Problem = { table: string; where: string; what: string };

/** Looks at every visible table of the page. Runs in the browser. */
async function inspect(page: Page, narrow: boolean): Promise<Problem[]> {
  return page.evaluate((isNarrow) => {
    const problems: Array<{ table: string; where: string; what: string }> = [];
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    const tables = [...document.querySelectorAll('table')].filter((table) => {
      if (table.closest('.sr-only')) return false;
      const box = table.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && getComputedStyle(table).visibility !== 'hidden';
    });
    for (const table of tables) {
      const name = table.querySelector('caption')?.textContent?.trim() ?? '(table)';
      const cells = [...table.querySelectorAll('th, td')];
      for (const cell of cells) {
        const style = getComputedStyle(cell);
        const label = (cell.textContent ?? '').trim().slice(0, 40);
        if (style.overflowWrap === 'anywhere' || style.wordBreak === 'break-all') {
          problems.push({
            table: name,
            where: label,
            what: `breaks words anywhere (${style.overflowWrap}/${style.wordBreak})`,
          });
        }
        // a cell whose content is wider than the cell is cut off or spills
        if (cell.scrollWidth > cell.clientWidth + 1) {
          problems.push({
            table: name,
            where: label,
            what: `content wider than the cell (${cell.scrollWidth} > ${cell.clientWidth})`,
          });
        }
        // a word that sits on two lines is a word that was split
        const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const text = node.textContent ?? '';
          for (const match of text.matchAll(/\S+/g)) {
            const range = document.createRange();
            range.setStart(node, match.index ?? 0);
            range.setEnd(node, (match.index ?? 0) + match[0].length);
            // a token wider than the widest column (28 rem) can only be split; ordinary words never are
            if (match[0].length > 30) continue;
            const tops = [...range.getClientRects()].map((r) => r.top);
            if (tops.length > 1 && Math.max(...tops) - Math.min(...tops) > 6) {
              problems.push({
                table: name,
                where: label,
                what: `word split across lines: "${match[0]}"`,
              });
            }
          }
        }
      }
      // the first column has room for a name
      const firstHead = table.querySelector('thead th');
      if (firstHead) {
        const width = firstHead.getBoundingClientRect().width;
        const least = (isNarrow ? 10 : 14) * rem - 2;
        if (width < least) {
          problems.push({
            table: name,
            where: (firstHead.textContent ?? '').trim(),
            what: `first column is ${Math.round(width)}px, under ${Math.round(least)}px`,
          });
        }
      }
      // a row that is half a screen tall is a table that was squeezed
      for (const row of table.querySelectorAll('tbody tr')) {
        const height = row.getBoundingClientRect().height;
        if (height > 170) {
          problems.push({
            table: name,
            where: (row.textContent ?? '').trim().slice(0, 40),
            what: `row is ${Math.round(height)}px tall`,
          });
        }
      }
    }
    return problems;
  }, narrow);
}

async function settle(page: Page) {
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expect(page.locator('[aria-busy="true"]'), `still loading: ${page.url()}`).toHaveCount(0, {
    timeout: 30_000,
  });
  await page.waitForTimeout(300);
}

test.describe('tables are readable', () => {
  // one after the other: sixteen pages at three sizes, and the server is shared with the other specs
  test.describe.configure({ mode: 'serial' });

  for (const size of SIZES) {
    test(`no squeezed, cut or split table at ${size.name}`, async ({ page }, info) => {
      // the sizes are set below; the phone project would only repeat the work
      test.skip(info.project.name === 'mobile', 'sizes are set by the test itself');
      test.setTimeout(240_000);
      await page.setViewportSize({ width: size.width, height: size.height });
      await startAs(page, info, 'manager');
      const failures: string[] = [];
      let tablesSeen = 0;
      for (const entry of PAGES) {
        await page.goto(entry.path);
        await settle(page);
        const stops = entry.tabs ?? [null];
        for (const tab of stops) {
          if (tab) {
            await page.getByRole('tab', { name: tab }).click();
            await settle(page);
          }
          const tables = await page.locator('table:not(.sr-only table)').count();
          tablesSeen += tables;
          const problems = await inspect(page, size.width < 800);
          for (const p of problems) {
            failures.push(
              `${entry.path}${tab ? ` [${tab}]` : ''} / ${p.table} / "${p.where}": ${p.what}`,
            );
          }
          if (process.env.TABLE_SHOTS && tables > 0) {
            const slug = tab
              ? `${entry.slug}-${tab.toLowerCase().replaceAll(' ', '-')}`
              : entry.slug;
            await page
              .locator('[role="region"]:has(table)')
              .first()
              .screenshot({ path: `docs/launch/screenshots/tabel-${slug}-${size.name}.png` });
          }
        }
      }
      expect(tablesSeen).toBeGreaterThan(8);
      expect(failures, failures.slice(0, 25).join('\n')).toEqual([]);
    });
  }

  // the check itself must be able to fail: squeeze the first column the way the old table did
  test('the check catches a squeezed table', async ({ page }, info) => {
    test.skip(info.project.name === 'mobile', 'sizes are set by the test itself');
    await page.setViewportSize({ width: 1366, height: 768 });
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/stok-realtime');
    await settle(page);
    expect(await inspect(page, false)).toEqual([]);
    // the page's policy refuses a new style sheet, so the cells are changed one by one
    await page.evaluate(() => {
      for (const cell of document.querySelectorAll<HTMLElement>(
        'table td:first-child, table th:first-child',
      )) {
        cell.style.setProperty('overflow-wrap', 'anywhere');
        cell.style.setProperty('min-width', '0');
        cell.style.setProperty('max-width', '4rem');
        cell.style.setProperty('width', '4rem');
        cell.style.setProperty('white-space', 'normal');
      }
    });
    const problems = await inspect(page, false);
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.map((p) => p.what).join(' ')).toMatch(
      /breaks words anywhere|first column|row is/,
    );
  });
});
