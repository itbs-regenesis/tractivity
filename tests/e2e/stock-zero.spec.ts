import type { Page } from '@playwright/test';
import { startAs } from './auth-helpers';
import { expect, test } from './fixtures';
import { skipCustomer } from './ui-helpers';

// A counter can be empty because Guardian has not restocked, so 0 is a real count. The day must
// start (and end) with some or all products at 0, and 0 must look different from "not counted".

test.describe.configure({ mode: 'serial' });

const inputs = (page: Page) => page.locator('input[inputmode="numeric"]');

async function toCountStep(page: Page) {
  await page.goto('/ba/mulai');
  await page.getByRole('radio').first().check();
  await page.getByRole('radio', { name: /Pagi/ }).check();
  await page.getByRole('button', { name: 'Hitung stok awal' }).click();
  await expect(page.getByRole('button', { name: 'Isi sisanya 0' })).toBeVisible();
}

async function openingCounts(page: Page): Promise<number[]> {
  const today = (await (await page.request.get('/api/v1/today')).json()) as {
    shift: { id: string };
  };
  const detail = (await (await page.request.get(`/api/v1/shifts/${today.shift.id}`)).json()) as {
    opening: Array<{ qty: number }>;
  };
  return detail.opening.map((c) => c.qty);
}

test.describe('opening the day with stock 0', () => {
  test('a mix of typed 0, a typed number and "Isi sisanya 0" starts the day', async ({
    page,
  }, info) => {
    await startAs(page, info, 'baZeroMix');
    await toCountStep(page);
    const start = page.getByRole('button', { name: 'Mulai hari kerja' });
    await expect(start).toBeDisabled();

    await inputs(page).nth(0).fill('0');
    await inputs(page).nth(1).fill('5');
    await expect(inputs(page).nth(0)).toHaveValue('0');
    await expect(page.getByText('2 dari 31 produk sudah dihitung')).toBeVisible();

    // 0 is shown as "Kosong", something not counted yet as "Belum diisi": never the same
    await expect(page.getByText('Kosong', { exact: true })).toHaveCount(1);
    await expect(page.getByText('Belum diisi', { exact: true })).toHaveCount(29);

    await page.getByRole('button', { name: 'Isi sisanya 0' }).click();
    await expect(start).toBeEnabled();
    await expect(page.getByText('Kosong', { exact: true })).toHaveCount(30);
    await expect(page.getByText('Belum diisi', { exact: true })).toHaveCount(0);
    await expect(page.getByText('31 produk, 5 pcs, 30 kosong')).toBeVisible();
    await start.click();
    await expect(page.getByText(/^Dibuka pukul \d{2}[.:]\d{2} di /)).toBeVisible();

    const counts = await openingCounts(page);
    expect(counts).toHaveLength(31);
    expect(counts.filter((q) => q === 0)).toHaveLength(30);
    expect(counts.filter((q) => q === 5)).toHaveLength(1);

    // selling is still allowed for a product that opened at 0, and the list says so
    await page.goto('/ba/jual');
    await skipCustomer(page);
    await expect(page.getByText('Stok awal 0')).toHaveCount(30);
    await page
      .getByRole('button', { name: /^Tambah / })
      .first()
      .click();
    await page.getByRole('button', { name: 'Simpan transaksi' }).click();
    await expect(page.getByText('Transaksi tersimpan')).toBeVisible();
  });

  test('the minus button works from "not counted" and lands on 0', async ({ page }, info) => {
    await startAs(page, info, 'baCount');
    await toCountStep(page);
    const first = page.getByRole('button', { name: /^Kurangi / }).first();
    await expect(first).toBeEnabled();
    await first.click();
    await expect(inputs(page).nth(0)).toHaveValue('0');
    await expect(page.getByText('1 dari 31 produk sudah dihitung')).toBeVisible();
    await expect(first).toBeDisabled(); // below 0 does not exist
  });

  test('every product typed as 0, one by one, starts the day', async ({ page }, info) => {
    await startAs(page, info, 'baZeroAll');
    await toCountStep(page);
    const start = page.getByRole('button', { name: 'Mulai hari kerja' });
    const boxes = inputs(page);
    expect(await boxes.count()).toBe(31);
    for (let i = 0; i < 31; i++) await boxes.nth(i).fill('0');
    await expect(page.getByText('31 produk, 0 pcs')).toBeVisible();
    await expect(start).toBeEnabled();
    await start.click();
    await expect(page.getByText(/^Dibuka pukul \d{2}[.:]\d{2} di /)).toBeVisible();
    expect((await openingCounts(page)).every((q) => q === 0)).toBe(true);
  });
});

test.describe('closing the day with stock 0', () => {
  test('a closing count of all 0 closes the day', async ({ page }, info) => {
    await startAs(page, info, 'baZeroAll');
    await page.goto('/ba/selesai');
    const close = page.getByRole('button', { name: 'Selesai hari kerja' });
    await expect(close).toBeDisabled();
    const boxes = inputs(page);
    for (let i = 0; i < 31; i++) await boxes.nth(i).fill('0');
    await expect(close).toBeEnabled();
    await close.click();
    await page.getByRole('button', { name: 'Ya, tutup hari kerja' }).click();
    await expect(page.getByRole('heading', { name: 'Hari kerja selesai' })).toBeVisible();
  });
});
