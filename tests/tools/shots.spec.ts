import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { test } from '@playwright/test';
import { accountsFor } from '../e2e/accounts';
import { ensureDayOpen, signInAs } from '../e2e/auth-helpers';
import { ORIGIN } from '../e2e/env';

// Takes a screenshot of every page at every viewport in both themes, for before and after
// comparison. SHOTS_DIR says where (default docs/revisi-1/sebelum). JPEG keeps the repository small.
const DIR = process.env.SHOTS_DIR ?? 'docs/revisi-1/sebelum';
const ONLY = process.env.SHOTS_ONLY?.split(',');

const VIEWPORTS = [
  { name: '320x568', width: 320, height: 568 },
  { name: '360x740', width: 360, height: 740 },
  { name: '390x844', width: 390, height: 844 },
  { name: '412x915', width: 412, height: 915 },
  { name: '800x1280', width: 800, height: 1280 },
  { name: '1280x800', width: 1280, height: 800 },
  { name: '1366x768', width: 1366, height: 768 },
  { name: '1920x1080', width: 1920, height: 1080 },
];
const THEMES = ['light', 'dark'] as const;
const a = accountsFor('desktop');

type Shot = { name: string; account: string; path: string; prepare?: 'count' | 'day' };
const SHOTS: Shot[] = [
  { name: 'masuk', account: '', path: '/login' },
  { name: 'ganti-sandi', account: a.baForced, path: '/ganti-sandi' },
  { name: 'aktifkan-2fa', account: a.spvNew, path: '/aktifkan-2fa' },
  { name: 'ba-hari-ini', account: a.baView, path: '/ba', prepare: 'day' },
  { name: 'ba-stok-awal', account: a.baCount, path: '/ba/mulai', prepare: 'count' },
  { name: 'ba-jual', account: a.baView, path: '/ba/jual', prepare: 'day' },
  { name: 'ba-performa', account: a.baView, path: '/ba/performa', prepare: 'day' },
  { name: 'ba-riwayat', account: a.baView, path: '/ba/riwayat', prepare: 'day' },
  { name: 'ba-akun', account: a.baView, path: '/ba/akun', prepare: 'day' },
  { name: 'dasbor-ringkasan', account: a.manager, path: '/dasbor' },
  { name: 'dasbor-capaian', account: a.manager, path: '/dasbor/capaian' },
  { name: 'dasbor-penjualan', account: a.manager, path: '/dasbor/penjualan' },
  { name: 'dasbor-perlu-dilihat', account: a.manager, path: '/dasbor/perhatian' },
  { name: 'dasbor-verifikasi', account: a.manager, path: '/dasbor/verifikasi' },
  { name: 'dasbor-pengguna', account: a.manager, path: '/dasbor/pengguna' },
  { name: 'dasbor-kpi', account: a.manager, path: '/dasbor/kpi' },
  { name: 'dasbor-hari-libur', account: a.manager, path: '/dasbor/hari-libur' },
  { name: 'dasbor-master', account: a.manager, path: '/dasbor/master' },
  { name: 'dasbor-pengaturan', account: a.manager, path: '/dasbor/pengaturan' },
  { name: 'dasbor-audit', account: a.manager, path: '/dasbor/audit' },
  { name: 'dasbor-akun', account: a.manager, path: '/dasbor/akun' },
];

for (const viewport of VIEWPORTS) {
  if (ONLY && !ONLY.includes(viewport.name)) continue;
  for (const theme of THEMES) {
    test(`shots ${viewport.name} ${theme}`, async ({ browser }) => {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        colorScheme: theme,
        isMobile: viewport.width < 600,
        hasTouch: viewport.width < 1000,
        baseURL: ORIGIN,
        locale: 'id-ID',
        timezoneId: 'Asia/Jakarta',
      });
      const dir = path.join(DIR, theme, viewport.name);
      mkdirSync(dir, { recursive: true });
      for (const shot of SHOTS) {
        const page = await context.newPage();
        await context.clearCookies();
        if (shot.account) await signInAs(context, shot.account);
        if (shot.prepare === 'day') await ensureDayOpen(page.request);
        await page.goto(shot.path, { waitUntil: 'networkidle' });
        if (shot.prepare === 'count') {
          await page
            .getByRole('radio')
            .first()
            .check()
            .catch(() => undefined);
          await page
            .getByRole('button', { name: 'Hitung stok awal' })
            .click()
            .catch(() => undefined);
        }
        await page.waitForTimeout(700); // charts and skeletons settle
        const file = path.join(dir, `${shot.name}.jpg`);
        await page.screenshot({ path: file, type: 'jpeg', quality: 60 });
        if (viewport.name === '390x844' || viewport.name === '1280x800') {
          await page.screenshot({
            path: path.join(dir, `${shot.name}.penuh.jpg`),
            type: 'jpeg',
            quality: 55,
            fullPage: true,
          });
        }
        await page.close();
      }
      await context.close();
    });
  }
}
