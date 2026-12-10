import type { Page } from '@playwright/test';
import type { AccountKey } from './accounts';
import { ensureDayOpen, startAs } from './auth-helpers';
import { expect, test } from './fixtures';

// Broken links are found by walking the app the way a person would (D118): every page of every
// role is opened, every link on it is followed, and a link that answers with an error, goes
// nowhere ("#"), or opens a new tab without rel="noopener" fails the test. The pages a role may
// not see are not linked to it, so the walk also proves the menus show only what is allowed.

const BA_PAGES = [
  '/ba',
  '/ba/jual',
  '/ba/traffic',
  '/ba/performa',
  '/ba/riwayat',
  '/ba/kalender',
  '/ba/akun',
  '/ba/bantuan',
];

const STAFF_PAGES = [
  '/dasbor',
  '/dasbor/capaian',
  '/dasbor/penjualan',
  '/dasbor/traffic',
  '/dasbor/stok-toko',
  '/dasbor/stok-toko/cek',
  '/dasbor/perhatian',
  '/dasbor/verifikasi',
  '/dasbor/kpi',
  '/dasbor/hari-libur',
  '/dasbor/pengguna',
  '/dasbor/ekspor',
  '/dasbor/akun',
  '/dasbor/bantuan',
  '/dasbor/kalender',
];
// the SPV has the export page since Revision 8 (R9), so it is no longer in this list
const MANAGER_ONLY_PAGES = ['/dasbor/master', '/dasbor/pengaturan', '/dasbor/audit'];

type Walk = { account: AccountKey; pages: string[]; home: string; mayNotSee: string[] };

const WALKS: Walk[] = [
  { account: 'baView', pages: BA_PAGES, home: '/ba', mayNotSee: ['/dasbor'] },
  { account: 'spv', pages: STAFF_PAGES, home: '/dasbor', mayNotSee: MANAGER_ONLY_PAGES },
  {
    account: 'manager',
    pages: [...STAFF_PAGES, ...MANAGER_ONLY_PAGES],
    home: '/dasbor',
    mayNotSee: [],
  },
];

/** Every link of the page that stays inside the app, as a path, plus what is wrong with the links. */
async function linksOf(page: Page) {
  return page.evaluate(() => {
    const paths: string[] = [];
    const wrong: string[] = [];
    for (const a of document.querySelectorAll<HTMLAnchorElement>('a')) {
      const raw = a.getAttribute('href');
      const name = (a.textContent ?? '').trim() || a.getAttribute('aria-label') || '(no name)';
      if (raw === null || raw === '' || raw === '#') {
        wrong.push(`"${name}" goes nowhere (href="${raw ?? ''}")`);
        continue;
      }
      if (raw.startsWith('#') || raw.startsWith('mailto:') || raw.startsWith('tel:')) continue;
      const url = new URL(a.href, window.location.href);
      if (a.target === '_blank' && !/\bnoopener\b/.test(a.rel)) {
        wrong.push(`"${name}" opens a new tab without rel="noopener"`);
      }
      if (url.origin !== window.location.origin) {
        wrong.push(`"${name}" leaves the app (${url.origin})`);
        continue;
      }
      paths.push(url.pathname + url.search);
    }
    return { paths, wrong };
  });
}

for (const walk of WALKS) {
  test(`${walk.account}: every page opens and every link on it works`, async ({ page }, info) => {
    test.setTimeout(240_000);
    await startAs(page, info, walk.account);
    // the DA pages show their title once the day is open; whether another test opened it first must not matter
    if (walk.account === 'baView') await ensureDayOpen(page.request);
    const followed = new Map<string, number>();
    const problems: string[] = [];

    for (const path of walk.pages) {
      const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
      if (response?.status() !== 200) {
        problems.push(`${path} answered ${response?.status()}`);
        continue;
      }
      await expect(
        page.getByRole('heading', { level: 1 }).first(),
        `${path} has a title`,
      ).toBeVisible();
      await page.waitForLoadState('networkidle').catch(() => undefined);

      const { paths, wrong } = await linksOf(page);
      for (const message of wrong) problems.push(`${path}: ${message}`);
      for (const target of new Set(paths)) {
        if (followed.has(target) || target.startsWith('/api/')) continue;
        const answer = await page.request.get(target, { maxRedirects: 0 });
        followed.set(target, answer.status());
        // 200 is a page; 3xx is a redirect the app made on purpose (for example to the sign in)
        if (answer.status() >= 400) problems.push(`${path} links to ${target}: ${answer.status()}`);
      }
    }

    // the menus of this role never point at a page it may not open
    await page.goto(walk.home, { waitUntil: 'domcontentloaded' });
    const home = await linksOf(page);
    for (const forbidden of walk.mayNotSee) {
      expect(
        home.paths.filter((p) => p === forbidden || p.startsWith(`${forbidden}/`)),
        `${walk.account} is not offered ${forbidden}`,
      ).toEqual([]);
    }

    expect(problems, 'broken or pointless links').toEqual([]);
  });
}
