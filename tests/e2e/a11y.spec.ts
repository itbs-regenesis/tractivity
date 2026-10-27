import { expectNoA11yViolations } from './a11y';
import { ensureDayOpen, startAs } from './auth-helpers';
import { expect, test } from './fixtures';

const SCHEMES = ['light', 'dark'] as const;

const DASH_PAGES = [
  '/dasbor',
  '/dasbor/capaian',
  '/dasbor/penjualan',
  '/dasbor/perhatian',
  '/dasbor/verifikasi',
  '/dasbor/kpi',
  '/dasbor/hari-libur',
  '/dasbor/master',
  '/dasbor/pengguna',
  '/dasbor/pengaturan',
  '/dasbor/audit',
  '/dasbor/akun',
];

for (const scheme of SCHEMES) {
  test.describe(`accessibility, ${scheme} theme`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('the sign in page', async ({ page }) => {
      await page.goto('/login');
      await expect(page.getByRole('heading', { level: 1, name: 'Masuk' })).toBeVisible();
      await expectNoA11yViolations(page, `/login (${scheme})`);
    });

    test('the BA screens', async ({ page }, info) => {
      await startAs(page, info, 'baView');
      await ensureDayOpen(page.request);
      for (const path of ['/ba', '/ba/jual', '/ba/performa', '/ba/riwayat', '/ba/akun']) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
        await expectNoA11yViolations(page, `${path} (${scheme})`);
      }
    });

    test('the opening count', async ({ page }, info) => {
      await startAs(page, info, 'baCount');
      await page.goto('/ba/mulai');
      await expect(page.getByRole('radio').first()).toBeVisible();
      await expectNoA11yViolations(page, `/ba/mulai outlet (${scheme})`);
      await page.getByRole('radio').first().check();
      await page.getByRole('button', { name: 'Hitung stok awal' }).click();
      await expect(page.getByRole('button', { name: 'Isi sisanya 0' })).toBeVisible();
      await expectNoA11yViolations(page, `/ba/mulai count (${scheme})`);
    });

    test('the dashboard pages', async ({ page }, info) => {
      test.setTimeout(120_000);
      await startAs(page, info, 'manager');
      for (const path of DASH_PAGES) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
        await expectNoA11yViolations(page, `${path} (${scheme})`);
      }
    });
  });
}
