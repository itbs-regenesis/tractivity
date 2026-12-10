import { startAs } from './auth-helpers';
import { expect, test } from './fixtures';

// Revision 10: the event calendar (D173) and the DA analysis (D174).

test.describe('event calendar', () => {
  test('the SPV ticks stores and records a discount event for every product', async ({
    page,
  }, info) => {
    await startAs(page, info, 'spv');
    await page.goto('/dasbor/kalender');
    await expect(page.getByRole('heading', { level: 1, name: 'Kalender event' })).toBeVisible();
    const name = `Beautyfest ${info.project.name} ${Date.now()}`;

    const stores = page.getByRole('region', { name: 'Pilih toko untuk event baru' });
    await stores.getByRole('checkbox').nth(0).check();
    await stores.getByRole('checkbox').nth(1).check();
    await stores.getByRole('button', { name: 'Tambahkan event (2 toko)' }).click();

    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Nama event').fill(name);
    await dialog.getByRole('button', { name: 'Simpan event' }).click();
    await expect(dialog.getByRole('alert')).toHaveText('Pilih minimal satu jenis promosi.');
    await dialog.getByRole('checkbox', { name: 'Diskon' }).check();
    await dialog.getByLabel('Isi massal (%)').fill('15');
    await dialog.getByRole('button', { name: 'Terapkan ke semua' }).click();
    await dialog.getByRole('button', { name: 'Simpan event' }).click();
    await expect(page.getByText('Event tersimpan.').first()).toBeVisible();

    const day = page.getByRole('region', { name: /^Tanggal / });
    await expect(day.getByRole('heading', { name })).toBeVisible();
    await expect(day.getByText(/Diskon \d+ produk/).first()).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Event bulan ini' }).getByText(name),
    ).toBeVisible();
  });

  test('a DA opens the calendar from the top bar, adds an event and removes it', async ({
    page,
  }, info) => {
    await startAs(page, info, 'baView');
    await page.goto('/ba');
    await page.getByRole('link', { name: 'Buka kalender event' }).click();
    await expect(page).toHaveURL(/\/ba\/kalender$/);
    const name = `Workshop ${info.project.name} ${Date.now()}`;

    const stores = page.getByRole('region', { name: 'Pilih toko untuk event baru' });
    await stores.getByRole('checkbox').first().check();
    await stores.getByRole('button', { name: /Tambahkan event \(1 toko\)/ }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Nama event').fill(name);
    await dialog.getByRole('checkbox', { name: 'Workshop' }).check();
    await dialog.getByRole('button', { name: 'Simpan event' }).click();

    const day = page.getByRole('region', { name: /^Tanggal / });
    await day.getByRole('button', { name: `Hapus: ${name}` }).click();
    await page.getByRole('button', { name: 'Hapus event' }).click();
    await expect(day.getByRole('heading', { name })).toHaveCount(0);
  });
});

test.describe('DA analysis', () => {
  test('the DA sees their history with period filters and can download it', async ({
    page,
  }, info) => {
    await startAs(page, info, 'baView');
    await page.goto('/ba/performa');
    await expect(
      page.getByRole('heading', { name: 'Riwayat dan analisis penjualan' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Bulan lalu' }).click();
    await expect(page.getByText('Nominal', { exact: true }).first()).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Unduh Excel' }).click();
    expect((await download).suggestedFilename()).toMatch(/^tractivity-performa-saya_.*\.xlsx$/);
  });

  test('the Manager opens the full analysis of one DA on Capaian', async ({ page }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/capaian');
    const summary = page.getByText(/^Lihat rincian /).first();
    await summary.click();
    await expect(page.getByRole('heading', { name: /^Analisis lengkap / })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Unduh Excel' })).toBeVisible();
    await expect(page.getByText('Unit terjual', { exact: true }).first()).toBeVisible();
  });
});
