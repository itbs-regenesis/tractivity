import { expectNoA11yViolations } from './a11y';
import { ensureDayOpen, startAs } from './auth-helpers';
import { expect, test } from './fixtures';
import { setScheme } from './ui-helpers';

const SCHEMES = ['light', 'dark'] as const;

const DASH_PAGES = [
  '/dasbor',
  '/dasbor/capaian',
  '/dasbor/penjualan',
  '/dasbor/traffic',
  '/dasbor/stok-toko',
  '/dasbor/stok-toko/cek',
  '/dasbor/stok-realtime',
  '/dasbor/scorecard',
  '/dasbor/scorecard/baru',
  '/dasbor/scorecard/template',
  '/dasbor/klasifikasi',
  '/dasbor/klasifikasi-manual',
  '/dasbor/aktivitas',
  '/dasbor/kalender',
  '/dasbor/kunjungan',
  '/dasbor/wawasan',
  '/dasbor/ekspor',
  '/dasbor/perhatian',
  '/dasbor/verifikasi',
  '/dasbor/kpi',
  '/dasbor/hari-libur',
  '/dasbor/master',
  '/dasbor/pengguna',
  '/dasbor/pengaturan',
  '/dasbor/audit',
  '/dasbor/akun',
  '/dasbor/bantuan',
];

for (const scheme of SCHEMES) {
  test.describe(`accessibility, ${scheme} theme`, () => {
    test.beforeEach(async ({ page }) => {
      await setScheme(page, scheme);
    });

    test('the sign in page', async ({ page }) => {
      await page.goto('/login');
      await expect(page.getByRole('heading', { level: 1, name: 'Masuk' })).toBeVisible();
      await expectNoA11yViolations(page, `/login (${scheme})`);
    });

    test('the DA screens', async ({ page }, info) => {
      test.setTimeout(90_000);
      await startAs(page, info, 'baView');
      await ensureDayOpen(page.request);
      for (const path of [
        '/ba',
        '/ba/jual',
        '/ba/traffic',
        '/ba/performa',
        '/ba/riwayat',
        '/ba/kalender',
        '/ba/akun',
        '/ba/bantuan',
      ]) {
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
      await page.getByRole('radio', { name: /Pagi/ }).check();
      await page.getByRole('button', { name: 'Hitung stok awal' }).click();
      await expect(page.getByRole('button', { name: 'Isi sisanya 0' })).toBeVisible();
      await expectNoA11yViolations(page, `/ba/mulai count (${scheme})`);
    });

    test('the system pages of the Superadmin', async ({ page }, info) => {
      await startAs(page, info, 'superadmin');
      await page.goto('/dasbor/sistem');
      await expect(page.getByRole('heading', { level: 1, name: 'Sistem' })).toBeVisible();
      for (const tab of ['Ringkasan', 'Sesi masuk', 'Keamanan masuk', 'Basis data']) {
        await page.getByRole('tab', { name: tab }).click();
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
        await expectNoA11yViolations(page, `/dasbor/sistem ${tab} (${scheme})`);
      }
    });

    test('the classification builder tabs', async ({ page }, info) => {
      await startAs(page, info, 'manager');
      await page.goto('/dasbor/klasifikasi');
      for (const tab of ['Hasil', 'Variabel', 'Kelas dan aturan', 'Nilai manual']) {
        await page.getByRole('tab', { name: tab }).click();
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
        await expectNoA11yViolations(page, `/dasbor/klasifikasi ${tab} (${scheme})`);
      }
    });

    test('the dashboard pages', async ({ page }, info) => {
      test.setTimeout(240_000);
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

// Overlays are where accessibility problems hide: they sit on top of the page, take the focus and
// have their own colors. Each one is scanned while it is open, in both themes.
for (const scheme of SCHEMES) {
  test.describe(`accessibility of overlays, ${scheme} theme`, () => {
    test.beforeEach(async ({ page }) => {
      await setScheme(page, scheme);
    });

    test('the confirm dialog and a toast', async ({ page, context }, info) => {
      await startAs(page, info, 'baView');
      await ensureDayOpen(page.request);
      await page.goto('/ba/akun');
      await page.getByRole('button', { name: 'Keluar', exact: true }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.waitForTimeout(400);
      await expectNoA11yViolations(page, `sign out dialog (${scheme})`);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);

      await context.setOffline(true);
      await expect(
        page.getByRole('region', { name: 'Pemberitahuan' }).getByRole('status'),
      ).toBeVisible();
      await page.waitForTimeout(400);
      await expectNoA11yViolations(page, `toast (${scheme})`);
      await context.setOffline(false);
    });

    test('the filters and the Lainnya menu', async ({ page }, info) => {
      await startAs(page, info, 'manager');
      await page.goto('/dasbor');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      // the filters are in the page itself (D96): open them on a phone, scan them where they are
      const filters = page.getByRole('region', { name: 'Saring data' });
      if (info.project.name === 'mobile') {
        await filters.getByRole('button', { name: /^Filter/ }).click();
      }
      await expect(filters.getByLabel('Wilayah')).toBeVisible();
      await expectNoA11yViolations(page, `filters (${scheme})`);

      if (info.project.name === 'mobile') {
        await page.getByRole('button', { name: 'Lainnya' }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await page.waitForTimeout(400);
        await expectNoA11yViolations(page, `Lainnya menu (${scheme})`);
      }
    });

    test('a form dialog (new KPI) and the question about discarding it', async ({ page }, info) => {
      await startAs(page, info, 'manager');
      await page.goto('/dasbor/kpi');
      await page.getByRole('button', { name: 'KPI baru' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.waitForTimeout(400);
      await expectNoA11yViolations(page, `KPI form (${scheme})`);
      await page.getByLabel('Nama KPI').fill('belum selesai');
      await page.getByRole('dialog').getByRole('button', { name: 'Batal' }).click();
      await expect(page.getByRole('heading', { name: 'Buang perubahan?' })).toBeVisible();
      await page.waitForTimeout(400);
      await expectNoA11yViolations(page, `discard question (${scheme})`);
    });
  });
}
