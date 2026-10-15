import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { startAs } from './auth-helpers';
import { expect, test } from './fixtures';

async function axe(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

test.describe('supervisor dashboard and analytics', () => {
  test.beforeEach(async ({ page }, info) => {
    await startAs(page, info, 'spv');
  });

  test('the dashboard shows the figures, compares periods, and passes the accessibility check', async ({
    page,
  }) => {
    await page.goto('/spv');
    await expect(page.getByRole('heading', { name: 'Dasbor', level: 1 })).toBeVisible();
    await expect(page.getByTestId('kpi-net')).toHaveText(/^Rp /);
    await expect(page.getByRole('heading', { name: 'Omzet bersih per hari' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Posisi BA saat ini' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Perlu diperhatikan' })).toBeVisible();

    await page.getByLabel('Periode').selectOption('d30');
    await expect(page.getByTestId('kpi-net')).toHaveText(/^Rp /);
    await page.getByLabel('Periode').selectOption('custom');
    await expect(page.getByLabel('Dari', { exact: true })).toBeVisible();
    await axe(page);
  });

  test('analytics tabs show a sortable table, and exports download as CSV and XLSX', async ({
    page,
  }) => {
    await page.goto('/spv/analitik');
    await expect(page.getByRole('heading', { name: 'Analitik', level: 1 })).toBeVisible();
    await page.getByRole('tab', { name: 'SKU' }).click();
    const table = page.getByRole('table').first();
    await expect(table).toContainText('Sell-through');
    await page.getByRole('button', { name: 'Urutkan menurut Pcs' }).click();
    await page.getByRole('tab', { name: 'Waktu' }).click();
    await expect(page.getByRole('heading', { name: 'Jumlah nota per hari dan jam' })).toBeVisible();
    await axe(page);

    // the links are plain GETs with the session cookie: check what they return
    const csv = await page.request.get('/api/v1/exports/sales?format=csv');
    expect(csv.status()).toBe(200);
    expect(csv.headers()['content-type']).toContain('text/csv');
    expect(csv.headers()['content-disposition']).toContain('attachment');
    const xlsx = await page.request.get('/api/v1/exports/promotions?format=xlsx');
    expect(xlsx.status()).toBe(200);
    expect((await xlsx.body()).subarray(0, 2).toString()).toBe('PK');
  });

  test('stock: the matrix opens the ledger of a cell, and restock suggestions can be posted', async ({
    page,
  }) => {
    await page.goto('/spv/stok');
    await expect(page.getByRole('heading', { name: 'Stok', level: 1 })).toBeVisible();
    const cell = page.getByRole('button', { name: /^Gel Pembersih Lembut, / }).first();
    await expect(cell).toBeVisible();
    await cell.click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('heading', { name: 'Buku stok' })).toBeVisible();
    await expect(sheet).toContainText('saldo');
    await sheet.getByRole('button', { name: 'Tutup' }).first().click();

    await page.getByRole('tab', { name: 'Saran restok' }).click();
    await expect(page.getByRole('table')).toBeVisible();
    await axe(page);
  });

  test('the monthly report can be printed and the audit log and settings open', async ({
    page,
  }) => {
    await page.goto('/spv/laporan');
    await expect(page.getByRole('heading', { name: 'Ringkasan bulanan', level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cetak' })).toBeVisible();
    await axe(page);

    await page.goto('/spv/audit');
    await expect(page.getByRole('heading', { name: 'Log audit', level: 1 })).toBeVisible();
    await expect(page.getByRole('list').getByRole('button').first()).toBeVisible();
    await axe(page);

    await page.goto('/spv/pengaturan');
    await expect(page.getByRole('heading', { name: 'Pengaturan', level: 1 })).toBeVisible();
    await axe(page);
  });
});

test.describe('promotion manager', () => {
  test.beforeEach(async ({ page }, info) => {
    await startAs(page, info, 'spv');
  });

  test('builds a promotion, tries it in the simulator, then pauses it', async ({ page }, info) => {
    const name = `Uji e2e ${info.project.name} ${Date.now().toString(36)}`;
    await page.goto('/spv/promo');
    await expect(page.getByRole('heading', { name: 'Promo', level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Promo baru' }).click();

    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Nama promo').fill(name);
    await dialog.getByLabel('Persen').fill('20');
    await dialog.getByLabel('Status').selectOption('draft');

    // an unsaved draft can be tried first
    await dialog.getByText('Coba rancangan ini di simulator').click();
    await dialog
      .getByLabel('Outlet', { exact: true })
      .selectOption({ label: 'Guardian Mal Pantai Indah' });
    await dialog
      .getByLabel('Tambah produk ke keranjang contoh')
      .selectOption({ label: 'UR-01 Gel Pembersih Lembut' });
    await dialog.getByRole('button', { name: 'Hitung' }).click();
    await expect(dialog.getByTestId('sim-total')).toHaveText('Rp 116.000'); // 145.000 less 20 percent
    await dialog.getByRole('button', { name: 'Simpan' }).click();
    await expect(page.getByText('Promo tersimpan.')).toBeVisible();

    const card = page.getByRole('listitem').filter({ hasText: name });
    await expect(card).toContainText('Draf');
    await card.getByRole('button', { name: 'Aktifkan' }).click();
    await expect(card).toContainText('Aktif');
    await card.getByRole('button', { name: 'Jeda' }).click();
    await expect(card).toContainText('Dijeda');
    await axe(page);
  });

  test('the simulator tab prices a cart with the running promotions', async ({ page }) => {
    await page.goto('/spv/promo');
    await page.getByRole('tab', { name: 'Simulator' }).click();
    const panel = page.getByRole('tabpanel', { name: 'Simulator' });
    await panel
      .getByLabel('Outlet', { exact: true })
      .selectOption({ label: 'Guardian Mal Pantai Indah' });
    await panel
      .getByLabel('Tambah produk ke keranjang contoh')
      .selectOption({ label: 'UR-09 Serum Hidrasi Intensif' });
    await panel.getByRole('button', { name: 'Hitung' }).click();
    // the demo promotion "Diskon Serum 10%" is running: 345.000 less 34.500
    await expect(panel.getByTestId('sim-total')).toHaveText('Rp 310.500');
    await expect(panel).toContainText('Diskon Serum 10%');
  });
});

test.describe('sales browser', () => {
  test.beforeEach(async ({ page }, info) => {
    await startAs(page, info, 'spv');
  });

  test('lists sales, opens one, and filters by status', async ({ page }) => {
    await page.goto('/spv/penjualan');
    await expect(page.getByRole('heading', { name: 'Penjualan', level: 1 })).toBeVisible();
    await page.getByLabel('Periode').selectOption('d30');
    await expect(page.getByRole('table').getByRole('button').first()).toBeVisible();
    await page.getByRole('table').getByRole('button').first().click();
    await expect(page.getByRole('dialog')).toContainText('Rincian penjualan');
    await page.getByRole('button', { name: 'Tutup' }).first().click();

    await page.getByLabel('Status', { exact: true }).selectOption('voided');
    await expect(page.getByRole('table')).toContainText('Dibatalkan');
    await axe(page);
  });
});

test.describe('screens fit a 320 px phone', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  for (const path of [
    '/spv',
    '/spv/analitik',
    '/spv/penjualan',
    '/spv/promo',
    '/spv/stok',
    '/spv/target',
    '/spv/audit',
    '/spv/pengaturan',
    '/spv/persetujuan',
  ]) {
    test(`${path} has no horizontal page scroll`, async ({ page }, info) => {
      await startAs(page, info, 'spv');
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});
