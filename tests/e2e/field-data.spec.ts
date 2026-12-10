import { openDayViaApi, startAs } from './auth-helpers';
import { expect, test } from './fixtures';
import { pickOption, skipCustomer } from './ui-helpers';

// One DA records a customer and Data Traffic; then the Manager reads both on the dashboard and the
// SPV counts the stock of a shop. The steps share state, so they run in order.
test.describe.configure({ mode: 'serial' });

const NAME = 'Ibu Sari Uji';

test.describe('customer, Data Traffic and stock visits', () => {
  test('a sale asks for the customer first; a bad number is refused; a skip is allowed', async ({
    page,
  }, info) => {
    await startAs(page, info, 'baField');
    await openDayViaApi(page.request);
    await page.goto('/ba/jual');

    // the question comes before the products, and the products are not there yet
    await expect(
      page.getByRole('heading', { level: 1, name: 'Siapa pelanggannya?' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /^Tambah / })).toHaveCount(0);
    const next = page.getByRole('button', { name: 'Lanjut pilih produk' });
    await expect(next).toBeDisabled();

    await page.getByLabel('Nama pelanggan').fill(NAME);
    await page.getByLabel('Nomor HP').fill('12345');
    await next.click();
    await expect(page.getByText('Nomor HP belum benar')).toBeVisible();

    await page.getByLabel('Nomor HP').fill('0812 3456 7890');
    await next.click();
    await expect(page.getByText(`Pelanggan: ${NAME}`)).toBeVisible();
    await page
      .getByRole('button', { name: /^Tambah / })
      .first()
      .click();
    await page.getByRole('button', { name: 'Simpan transaksi' }).click();
    await expect(page.getByText('Transaksi tersimpan')).toBeVisible();
    await expect(page.getByText(`Pelanggan: ${NAME}`)).toBeVisible();

    // the next customer: the DA skips, because the customer prefers not to be recorded
    await page.getByRole('button', { name: 'Catat transaksi lagi' }).click();
    await skipCustomer(page);
    await expect(page.getByText('Pelanggan tidak dicatat')).toBeVisible();
    await page
      .getByRole('button', { name: /^Tambah / })
      .first()
      .click();
    await page.getByRole('button', { name: 'Simpan transaksi' }).click();
    await expect(page.getByText('Transaksi tersimpan')).toBeVisible();
  });

  test('Data Traffic: numbers that do not add up are refused, a save shows when it was recorded', async ({
    page,
  }, info) => {
    await startAs(page, info, 'baField');
    await page.goto('/ba/traffic');
    await expect(page.getByRole('heading', { level: 1, name: 'Data traffic' })).toBeVisible();
    // the Uriage purchases come from the sales log, two were recorded above
    await expect(page.getByText('Transaksi Uriage dari catatan penjualanmu')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Simpan data traffic' })).toBeEnabled();

    await page.getByLabel('Orang yang datang ke toko', { exact: true }).fill('30');
    await page.getByLabel('Orang yang kamu approach', { exact: true }).fill('45');
    await expect(page.getByText('Tidak boleh lebih dari orang yang datang ke toko.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Simpan data traffic' })).toBeDisabled();

    await page.getByLabel('Orang yang kamu approach', { exact: true }).fill('18');
    await page
      .getByLabel('Berapa orang yang masuk ke lorong derma skincare', { exact: true })
      .fill('7');
    await page.getByRole('button', { name: 'Simpan data traffic' }).click();
    await expect(page.getByText('Data traffic tersimpan.')).toBeVisible();
    await expect(
      page.getByText(/^Tersimpan \d{2}[.:]\d{2} · Diambil \d{2}[.:]\d{2}$/),
    ).toBeVisible();

    // updating is a new version, not an overwrite
    await page.getByLabel('Orang yang datang ke toko', { exact: true }).fill('34');
    // the first toast is still on screen, so wait for the server and not for the words
    await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/traffic')),
      page.getByRole('button', { name: 'Simpan data traffic' }).click(),
    ]);
  });

  test('the Manager sees the customer and the Data Traffic, with when it was recorded', async ({
    page,
  }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/penjualan?p=today');
    await expect(page.getByRole('heading', { level: 1, name: 'Penjualan' })).toBeVisible();
    await expect(page.getByRole('cell', { name: new RegExp(NAME) }).first()).toBeVisible();
    await expect(page.getByText('+6281234567890').first()).toBeVisible();
    await expect(page.getByText('Tidak berkenan dicatat').first()).toBeVisible();

    await page.goto('/dasbor/traffic?p=today');
    await expect(page.getByRole('heading', { level: 1, name: 'Data traffic' })).toBeVisible();
    await expect(page.getByText('Dari datang sampai membeli')).toBeVisible();
    const row = page.getByRole('row').filter({ hasText: `Uji e2e-ba-field` });
    await expect(row.first()).toContainText('34');
    await expect(row.first()).toContainText('Diambil');
    // two saves are two versions; the sheet shows both, newest first
    await row
      .first()
      .getByRole('button', { name: /Versi 2/ })
      .click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByText('Versi 2')).toBeVisible();
    await expect(sheet.getByText('Versi 1')).toBeVisible();
    await expect(sheet.getByText('Terbaru', { exact: true })).toBeVisible();
  });

  test('the SPV counts a shop and the Manager sees the green light to restock', async ({
    page,
    context,
  }, info) => {
    await startAs(page, info, 'spv');
    await page.goto('/dasbor/stok-toko');
    await expect(page.getByRole('heading', { level: 1, name: 'Stok toko' })).toBeVisible();
    await page.getByRole('link', { name: 'Cek stok toko' }).click();
    await expect(page).toHaveURL(/stok-toko\/cek/);

    const save = page.getByRole('button', { name: 'Simpan hitungan' });
    await expect(save).toBeDisabled();
    const shop = page.getByLabel('Toko');
    // the list has the placeholder first, then the shops
    await shop.click();
    expect(await page.getByRole('listbox').getByRole('option').count()).toBeGreaterThan(1);
    await page.keyboard.press('Escape');
    // on a phone the list is a sheet that slides away: wait for it before opening it again
    await expect(page.getByRole('listbox')).toBeHidden();
    const shopName = await pickOption(page, shop, { index: 1 });
    await expect(save).toBeDisabled(); // nothing counted yet

    // count two products: one almost out (1), one fine (9)
    const boxes = page.locator('input[inputmode="numeric"]');
    await boxes.nth(0).fill('1');
    await boxes.nth(1).fill('9');
    await expect(page.getByText('2 produk dihitung, 1 menipis')).toBeVisible();
    await page.getByLabel('Sarankan restock ke Guardian').check();
    await page.getByLabel('Catatan').fill('Rak depan hampir kosong');
    await expect(save).toBeEnabled();
    await save.click();
    await expect(page).toHaveURL(/\/dasbor\/stok-toko$/);
    await expect(page.getByText('Hitungan stok tersimpan.')).toBeVisible();

    // the Manager sees the shop at the top with the restock status, the count and who counted
    await context.clearCookies();
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/stok-toko');
    const card = page.getByRole('listitem').filter({ hasText: shopName.trim() }).first();
    await expect(card).toContainText('Perlu restock');
    await expect(card).toContainText('Rak depan hampir kosong');
    await expect(card).toContainText('Dihitung');
    await card.getByRole('button', { name: 'Lihat hitungan' }).click();
    await expect(page.getByRole('dialog')).toContainText('Menipis');
  });

  test('the Manager downloads all data in one Excel file; the SPV gets the operational part only', async ({
    page,
    context,
  }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/ekspor');
    await expect(page.getByRole('heading', { level: 1, name: 'Ekspor data' })).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Unduh semua (Excel)' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^tractivity-semua-data_.*\.xlsx$/);

    await context.clearCookies();
    await startAs(page, info, 'spv');
    await page.goto('/dasbor/ekspor');
    await expect(page.getByRole('heading', { level: 1, name: 'Ekspor data' })).toBeVisible();
    await expect(
      page.getByText(/Data pelanggan, akun, pengaturan, dan log audit hanya untuk Manager/),
    ).toBeVisible();
    // what only the Manager may take is not offered, and the personal data badge is gone
    await expect(page.getByText('Pelanggan', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Log audit', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Berisi data pribadi')).toHaveCount(0);
    const [spvDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Unduh semua (Excel)' }).click(),
    ]);
    expect(spvDownload.suggestedFilename()).toMatch(/^tractivity-semua-data_.*.xlsx$/);
    // the server refuses what the page does not offer
    const denied = await page.request.get(
      '/api/v1/exports/pelanggan?from=2026-01-01&to=2026-12-31&format=csv',
    );
    expect(denied.status()).toBe(403);
  });
});
