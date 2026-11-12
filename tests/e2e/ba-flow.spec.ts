import type { Page } from '@playwright/test';
import { startAs } from './auth-helpers';
import { expect, test } from './fixtures';
import { skipCustomer } from './ui-helpers';

// One BA works through a whole day, so these steps share state and run in order.
test.describe.configure({ mode: 'serial' });

/** The product shown first in a count list, from the accessible name of its number box. */
async function firstProductName(page: Page): Promise<string> {
  const label = (await page.locator('label.sr-only').first().textContent()) ?? '';
  return label.replace(/^Jumlah /, '').trim();
}

test.describe('a BA works one whole day', () => {
  let product = '';

  test('today asks the BA to start the day first', async ({ page }, info) => {
    await startAs(page, info, 'baFlow');
    await page.goto('/ba');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Halo,');
    await expect(page.getByRole('link', { name: 'Mulai hari kerja' })).toBeVisible();

    // selling is not possible before the opening count
    await page.goto('/ba/jual');
    await expect(page.getByText('Mulai hari kerja dulu')).toBeVisible();
  });

  test('opening count: pick an outlet, count the stock, start', async ({ page }, info) => {
    await startAs(page, info, 'baFlow');
    await page.goto('/ba/mulai');

    await expect(page.getByRole('heading', { name: 'Mulai hari kerja' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Hitung stok awal' })).toBeDisabled();
    await page.getByRole('radio').first().check();
    await page.getByRole('radio', { name: /Pagi/ }).check();
    await page.getByRole('button', { name: 'Hitung stok awal' }).click();

    // nothing to prefill on the first day, and the save button waits for every product
    await expect(page.getByText('Belum ada stok akhir sebelumnya')).toBeVisible();
    const save = page.getByRole('button', { name: 'Mulai hari kerja' });
    await expect(save).toBeDisabled();
    await expect(page.getByText('0 dari 31 produk sudah dihitung')).toBeVisible();

    product = await firstProductName(page);
    await page.getByRole('button', { name: 'Isi sisanya 0' }).click();
    await expect(save).toBeEnabled();
    await page.getByLabel(`Jumlah ${product}`).fill('6');
    await expect(page.getByText('31 produk, 6 pcs')).toBeVisible();

    await save.click();
    await expect(page).toHaveURL(/\/ba$/);
    await expect(page.getByText(/^Dibuka pukul \d{2}[.:]\d{2} di /)).toBeVisible();
  });

  test('a sale takes seconds and can be cancelled right after', async ({ page }, info) => {
    await startAs(page, info, 'baFlow');
    await page.goto('/ba/jual');
    await skipCustomer(page);

    // a product tapped twice makes a line of 2
    await page
      .getByRole('button', { name: `Tambah ${product}` })
      .first()
      .click();
    await expect(page.getByText('1 produk, 1 pcs')).toBeVisible();
    await page
      .getByRole('button', { name: `Tambah ${product}` })
      .first()
      .click();
    await expect(page.getByText('1 produk, 2 pcs')).toBeVisible();
    await page.getByRole('button', { name: 'Simpan transaksi' }).click();
    await expect(page.getByText('Transaksi tersimpan')).toBeVisible();

    // cancel inside the window: the sale no longer counts
    await page.getByRole('button', { name: 'Batalkan' }).click();
    await expect(page.getByText('Transaksi dibatalkan.')).toBeVisible();

    // the question about the next customer is back, then the list
    await skipCustomer(page);
    await page
      .getByRole('button', { name: `Tambah ${product}` })
      .first()
      .click();
    await page
      .getByRole('button', { name: `Tambah ${product}` })
      .first()
      .click();
    await page.getByRole('button', { name: 'Simpan transaksi' }).click();
    await expect(page.getByText('Transaksi tersimpan')).toBeVisible();

    await page.goto('/ba');
    await expect(page.getByText('Unit terjual')).toBeVisible();
    const summary = page.locator('section').filter({ hasText: 'Unit terjual' }).first();
    await expect(summary).toContainText('2');
  });

  test('the performance screen shows today against the targets', async ({ page }, info) => {
    await startAs(page, info, 'baFlow');
    await page.goto('/ba/performa');
    await expect(page.getByRole('heading', { level: 1, name: 'Performa saya' })).toBeVisible();
    await expect(page.getByText('Skor gabungan').first()).toBeVisible();
    await expect(page.getByText('Hari ini').first()).toBeVisible();
    await expect(page.getByText('Minggu ini').first()).toBeVisible();
    await expect(page.getByText('Bulan ini').first()).toBeVisible();
  });

  test('closing count: starts empty, asks for confirmation, then locks the day', async ({
    page,
  }, info) => {
    await startAs(page, info, 'baFlow');
    await page.goto('/ba/selesai');

    const close = page.getByRole('button', { name: 'Selesai hari kerja' });
    await expect(close).toBeDisabled();
    await page.getByRole('button', { name: 'Isi sisanya 0' }).click();
    await page.getByLabel(`Jumlah ${product}`).fill('4');
    await close.click();

    await expect(page.getByRole('heading', { name: 'Tutup hari kerja?' })).toBeVisible();
    await page.getByRole('button', { name: 'Ya, tutup hari kerja' }).click();
    await expect(page).toHaveURL(/\/ba$/);
    await expect(page.getByRole('heading', { name: 'Hari kerja selesai' })).toBeVisible();

    // no more sales on a closed day
    await page.goto('/ba/jual');
    await expect(page.getByText('Hari kerja sudah ditutup')).toBeVisible();
  });

  test('history shows the day, and a sale can be voided later with a reason', async ({
    page,
  }, info) => {
    await startAs(page, info, 'baFlow');
    await page.goto('/ba/riwayat');
    await expect(page.getByText('Selesai').first()).toBeVisible();
    await page
      .getByRole('button', { name: /Selesai/ })
      .first()
      .click();
    await expect(page.getByText('Rincian hari kerja')).toBeVisible();
    await expect(page.getByText('Stok awal')).toBeVisible();
    await expect(page.getByText('Stok akhir')).toBeVisible();

    // the cancelled sale from earlier is listed as cancelled, the other one can still be voided
    await expect(page.getByText('Dibatalkan').first()).toBeVisible();
    await page.getByRole('button', { name: 'Batalkan' }).first().click();
    await expect(page.getByRole('heading', { name: 'Batalkan transaksi ini?' })).toBeVisible();
    const confirm = page.getByRole('button', { name: 'Ya, batalkan' });
    await expect(confirm).toBeDisabled();
    await page.getByLabel('Alasan pembatalan').fill('salah input produk');
    await confirm.click();
    await expect(page.getByText('Alasan: salah input produk')).toBeVisible();
  });
});
