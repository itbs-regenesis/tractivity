import { startAs } from './auth-helpers';
import { expect, test } from './fixtures';

// Revision 9 (D170): the help page is a guide per feature, filtered by role, with a search.

test.describe('the help page', () => {
  test('an SPV reads the staff guide without the Manager sections, and the search opens the answer', async ({
    page,
  }, info) => {
    await startAs(page, info, 'spv');
    await page.goto('/dasbor/bantuan');
    await expect(page.getByRole('heading', { level: 1, name: 'Bantuan' })).toBeVisible();
    const contents = page.getByRole('navigation', { name: 'Daftar isi' });
    await expect(contents.getByRole('link', { name: 'Stok realtime' })).toBeVisible();
    await expect(contents.getByRole('link', { name: 'KPI dan target' })).toHaveCount(0);
    await expect(contents.getByRole('link', { name: 'Pengaturan' })).toHaveCount(0);

    await page.getByLabel('Cari di bantuan').fill('stok perkiraan');
    await expect(page.getByRole('status').filter({ hasText: 'topik cocok' })).toBeVisible();
    // a found topic is open: its formula is readable without a click
    await expect(page.getByText('Dihitung - Terjual sejak itu').first()).toBeVisible();

    await page.getByLabel('Cari di bantuan').fill('kata yang tidak ada di bantuan');
    await expect(page.getByText('Tidak ada topik yang cocok')).toBeVisible();
  });

  test('a Manager sees the Manager sections', async ({ page }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/bantuan');
    const contents = page.getByRole('navigation', { name: 'Daftar isi' });
    await expect(contents.getByRole('link', { name: 'KPI dan target' })).toBeVisible();
    await contents.getByRole('link', { name: 'Pengguna dan toko kerja DA' }).click();
    await page.getByText('Bagaimana mengatur toko kerja DA?').click();
    await expect(page.getByText('Simpan toko kerja').first()).toBeVisible();
  });
});
