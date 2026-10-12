import AxeBuilder from '@axe-core/playwright';
import type { APIRequestContext, Page } from '@playwright/test';
import { accountsFor, ORIGIN, signInViaApi } from './auth-helpers';
import { expect, test } from './fixtures';

/**
 * The selling flows, end to end, against a brand new outlet that this run creates (stock opening
 * is one time per outlet, so a reused outlet could not show the wizard twice). Serial, because
 * each step builds on the stock the previous one left.
 */
test.describe.configure({ mode: 'serial' });

const headers = {
  origin: ORIGIN,
  'x-requested-with': 'uriage-sales',
};
const ipFor = () => `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.9`;

let outletCode = '';
let outletId = '';

async function post(request: APIRequestContext, path: string, data: unknown) {
  return request.post(`/api/v1${path}`, {
    headers: { ...headers, 'x-forwarded-for': ipFor() },
    data,
  });
}

test.beforeAll(async ({ browser }, info) => {
  const projectName = info.project.name;
  const context = await browser.newContext({ baseURL: ORIGIN });
  await signInViaApi(context.request, accountsFor(projectName).spv);
  outletCode = `E2E${projectName[0]?.toUpperCase()}${Date.now().toString(36).toUpperCase()}`;
  const created = await post(context.request, '/outlets', {
    code: outletCode,
    name: `Outlet Uji ${outletCode}`,
    city: 'Jakarta',
  });
  expect(created.status()).toBe(201);
  outletId = ((await created.json()) as { id: string }).id;
  await context.close();
});

async function startShop(page: Page, projectName: string) {
  await signInViaApi(page.request, accountsFor(projectName).shopBa);
  const put = await page.request.put('/api/v1/me/outlet', {
    headers: { ...headers, 'x-forwarded-for': ipFor() },
    data: { outletId },
  });
  expect(put.status()).toBe(200);
}

const card = (page: Page, name: RegExp | string) =>
  page.getByRole('button', { name: typeof name === 'string' ? new RegExp(name) : name });

test.describe('opening stock, selling and undoing', () => {
  test('a new outlet asks for the one time opening count, and Jual waits for it', async ({
    page,
  }, info) => {
    await startShop(page, info.project.name);

    await page.goto('/ba/jual');
    await expect(page.getByRole('heading', { name: 'Stok awal belum dihitung' })).toBeVisible();
    await page.getByRole('link', { name: 'Hitung stok awal' }).click();

    await expect(page.getByRole('heading', { name: 'Hitung stok awal', level: 1 })).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('listitem').filter({ hasText: 'UR-01' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /^Periksa dan simpan/ })).toContainText(
      '31 produk, 186 pcs',
    );

    // the counted shelf differs from the default for one SKU
    await page.getByRole('button', { name: 'Kurangi Gel Pembersih Lembut' }).click();
    await expect(page.getByRole('button', { name: /^Periksa dan simpan/ })).toContainText(
      '31 produk, 185 pcs',
    );

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

    await page.getByRole('button', { name: /^Periksa dan simpan/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('hanya bisa dicatat sekali');
    await dialog.getByRole('button', { name: 'Ya, simpan stok awal' }).click();

    // locked now: the list of stock replaces the wizard
    await expect(page.getByRole('heading', { name: 'Stok', level: 1 })).toBeVisible();
    await expect(page.getByText('Stok di Outlet Uji')).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('listitem').filter({ hasText: 'UR-01' }),
    ).toContainText('5');
  });

  test('stock can be filtered and searched', async ({ page }, info) => {
    await startShop(page, info.project.name);
    await page.goto('/ba/stok');
    await expect(
      page.getByRole('main').getByRole('listitem').filter({ hasText: 'UR-02' }),
    ).toContainText('6');
    await page.getByLabel('Cari produk, kode, atau barcode').fill('serum');
    await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(3);
    await page.getByLabel('Cari produk, kode, atau barcode').fill('');
    await page.getByRole('button', { name: 'Habis', exact: true }).click();
    await expect(page.getByText('Tidak ada yang cocok dengan pencarian.')).toBeVisible();
  });

  test('sells a product, shows the receipt, drops the stock, and can be undone', async ({
    page,
  }, info) => {
    await startShop(page, info.project.name);
    await page.goto('/ba/jual');
    await expect(page.getByRole('heading', { name: 'Jual', level: 1 })).toBeVisible();

    await card(page, /Gel Pembersih Lembut/).click();
    await page.getByRole('button', { name: /^Lihat keranjang/ }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByTestId('cart-total')).toHaveText('Rp 145.000');
    await sheet.getByRole('button', { name: 'Lanjut' }).click();
    await expect(sheet.getByRole('heading', { name: 'Konfirmasi penjualan' })).toBeVisible();
    await sheet.getByRole('button', { name: 'Simpan penjualan' }).click();

    await expect(page.getByRole('heading', { name: 'Penjualan tersimpan' })).toBeVisible();
    await expect(page.getByTestId('receipt-no')).toHaveText(
      new RegExp(`^${outletCode}-\\d{6}-0001$`),
    );

    await page.goto('/ba/stok');
    await expect(
      page.getByRole('main').getByRole('listitem').filter({ hasText: 'UR-01' }),
    ).toContainText('4');

    // undo right away: the sale is cancelled and the stock comes back
    await page.goto('/ba/riwayat');
    await page.getByRole('button', { name: new RegExp(`${outletCode}-\\d{6}-0001`) }).click();
    const detail = page.getByRole('dialog');
    await expect(detail).toContainText('Gel Pembersih Lembut');
    await detail.getByRole('button', { name: 'Batalkan penjualan' }).click();
    await page.getByLabel('Alasan pembatalan').fill('Pembeli berubah pikiran');
    await page.getByRole('button', { name: 'Ya, batalkan' }).click();
    await expect(detail.getByText('Penjualan dibatalkan dan stok dikembalikan.')).toBeVisible();

    await page.goto('/ba/stok');
    await expect(
      page.getByRole('main').getByRole('listitem').filter({ hasText: 'UR-01' }),
    ).toContainText('5');
  });

  test('an automatic promotion appears in the cart and is the price the server saves', async ({
    page,
  }, info) => {
    await startShop(page, info.project.name);
    await page.goto('/ba/jual');
    await card(page, /Serum Hidrasi Intensif/).click();
    await page.getByRole('button', { name: /^Lihat keranjang/ }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByText('Diskon Serum 10%: hemat Rp 34.500')).toBeVisible();
    await expect(sheet.getByTestId('cart-total')).toHaveText('Rp 310.500');

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

    await sheet.getByRole('button', { name: 'Lanjut' }).click();
    await sheet.getByRole('button', { name: 'Simpan penjualan' }).click();
    await expect(page.getByRole('heading', { name: 'Penjualan tersimpan' })).toBeVisible();
    await expect(page.getByText('Rp 310.500').first()).toBeVisible();
  });

  test('a price changed behind the BA is announced and needs a second confirmation', async ({
    page,
    browser,
  }, info) => {
    await startShop(page, info.project.name);
    await page.goto('/ba/jual');
    await card(page, /Busa Pembersih Wajah/).click();
    await page.getByRole('button', { name: /^Lihat keranjang/ }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByTestId('cart-total')).toHaveText('Rp 135.000');
    await sheet.getByRole('button', { name: 'Lanjut' }).click();

    // meanwhile a supervisor sets a cheaper price for this outlet
    const boss = await browser.newContext({ baseURL: ORIGIN });
    await signInViaApi(boss.request, accountsFor(info.project.name).spv);
    const products = await boss.request.get('/api/v1/products', { params: { q: 'UR-02' } });
    const productId = (
      (await products.json()) as { items: Array<{ id: string; skuCode: string }> }
    ).items.find((p) => p.skuCode === 'UR-02')?.id;
    const price = await post(boss.request, '/outlet-prices', {
      outletId,
      productId,
      price: 120_000,
      validFrom: new Date(Date.now() - 60_000).toISOString(),
    });
    expect(price.status()).toBe(201);
    await boss.close();

    await sheet.getByRole('button', { name: 'Simpan penjualan' }).click();
    const alert = sheet.getByRole('alert');
    await expect(alert).toContainText('Harga atau promo diperbarui');
    await expect(alert).toContainText('Rp 135.000');
    await expect(alert).toContainText('Rp 120.000');
    // nothing was saved: back on the cart step, now showing the new price
    await expect(sheet.getByTestId('cart-total')).toHaveText('Rp 120.000');

    await sheet.getByRole('button', { name: 'Lanjut' }).click();
    await sheet.getByRole('button', { name: 'Simpan penjualan' }).click();
    await expect(page.getByRole('heading', { name: 'Penjualan tersimpan' })).toBeVisible();
    await expect(page.getByText('Rp 120.000').first()).toBeVisible();
  });

  test('history lists the sales by day and marks the cancelled one', async ({ page }, info) => {
    await startShop(page, info.project.name);
    await page.goto('/ba/riwayat');
    await expect(page.getByRole('heading', { name: 'Riwayat', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Hari ini' })).toBeVisible();
    // earlier runs leave sales of the same BA in other outlets: look only at this run's receipts
    const mine = page.getByRole('button', { name: new RegExp(`${outletCode}-[0-9]{6}`) });
    await expect(mine).toHaveCount(3);
    await expect(mine.filter({ hasText: 'Dibatalkan' })).toHaveCount(1);

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });

  test('the sell screen fits a 320 px phone without sideways scrolling', async ({ page }, info) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await startShop(page, info.project.name);
    for (const path of ['/ba/jual', '/ba/stok', '/ba/riwayat']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });
});
