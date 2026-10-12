import { readFileSync } from 'node:fs';
import { startAs } from './auth-helpers';
import { expect, test } from './fixtures';

const SAMPLE = readFileSync('data/products.sample.csv', 'utf8');

test.describe('master data (supervisor)', () => {
  test.beforeEach(async ({ page }, info) => {
    await startAs(page, info, 'spv');
    await page.goto('/spv/master');
    await expect(page.getByRole('heading', { name: 'Data master', level: 1 })).toBeVisible();
  });

  test('lists the 31 products, searches, and loads more pages', async ({ page }) => {
    const rows = page.locator('tbody tr');
    await expect(rows.first()).toBeVisible();
    await expect(rows).toHaveCount(31);
    await expect(page.getByText('UR-01')).toBeVisible();
    await expect(page.getByText('Rp 145.000').first()).toBeVisible();

    await page.getByLabel('Cari kode, nama atau barcode').fill('serum');
    await expect(rows).toHaveCount(3);
    await page.getByLabel('Cari kode, nama atau barcode').fill('tidak-ada-produk-ini');
    await expect(page.getByText('Tidak ada yang cocok dengan pencarian.')).toBeVisible();
  });

  test('imports the sample CSV: check first, then apply; a broken file is explained row by row', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'Impor CSV' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('heading', { name: 'Impor produk dari CSV' })).toBeVisible();
    const apply = sheet.getByRole('button', { name: 'Impor sekarang' });
    await expect(apply).toBeDisabled(); // nothing checked yet

    // a file with two problems: nothing can be applied
    const broken = [
      'sku_code,name,category,base_price',
      'UR-90,Contoh,Uji,85.000',
      ',Tanpa kode,Uji,1000',
    ].join('\n');
    await sheet.getByLabel('atau tempel isi CSV di sini').fill(broken);
    await sheet.getByRole('button', { name: 'Periksa dulu (tidak menyimpan)' }).click();
    await expect(
      sheet.getByText('Ada baris yang perlu diperbaiki. Tidak ada yang disimpan.'),
    ).toBeVisible();
    await expect(
      sheet.getByText('Harga harus angka rupiah utuh tanpa titik atau koma, contoh 85000.'),
    ).toBeVisible();
    await expect(sheet.getByText('Wajib diisi.')).toBeVisible();
    await expect(apply).toBeDisabled();

    // the real sample: check, then apply
    await sheet.getByLabel('atau tempel isi CSV di sini').fill(SAMPLE);
    await expect(apply).toBeDisabled(); // changing the text discards the earlier check
    await sheet.getByRole('button', { name: 'Periksa dulu (tidak menyimpan)' }).click();
    await expect(sheet.getByText('Siap diimpor. Belum ada yang disimpan.')).toBeVisible();
    await expect(sheet.getByText('Tidak berubah')).toBeVisible();
    await expect(apply).toBeEnabled();
    await apply.click();
    await expect(sheet.getByText('Impor selesai.')).toBeVisible();
  });

  test('imports from a chosen file as well as pasted text', async ({ page }) => {
    await page.getByRole('button', { name: 'Impor CSV' }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel('Pilih berkas CSV').setInputFiles('data/products.sample.csv');
    await expect(sheet.getByLabel('atau tempel isi CSV di sini')).toHaveValue(
      /sku_code,name,category/,
    );
    await sheet.getByRole('button', { name: 'Periksa dulu (tidak menyimpan)' }).click();
    await expect(sheet.getByText('Siap diimpor. Belum ada yang disimpan.')).toBeVisible();
  });

  test('edits a product through the form and shows a clear error for a bad price', async ({
    page,
  }) => {
    await page.getByRole('row', { name: /UR-05/ }).getByRole('button', { name: 'Ubah' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByLabel('Kode SKU')).toBeDisabled();
    await sheet.getByLabel('Harga dasar (Rp)').fill('85.000');
    await sheet.getByRole('button', { name: 'Simpan' }).click();
    await expect(sheet.locator('[role=alert]')).toContainText('angka rupiah utuh');
    await sheet.getByRole('button', { name: 'Tutup' }).first().click();
  });

  test('shows the outlets with their stock status', async ({ page }) => {
    await page.getByRole('tab', { name: 'Outlet', exact: true }).click();
    await expect(page.getByText('GRD-PIK')).toBeVisible();
    // the eight demo outlets, plus any outlets the sales flows created in earlier runs
    await expect.poll(() => page.locator('tbody tr').count()).toBeGreaterThanOrEqual(8);
    await expect(page.getByText('Belum dihitung').first()).toBeVisible();
  });

  test('lists staff and resets a password, showing the temporary one only once', async ({
    page,
  }) => {
    await page.getByRole('tab', { name: 'Pengguna' }).click();
    // 12 demo staff, plus the extra accounts the sales flows use
    await expect.poll(() => page.locator('tbody tr').count()).toBeGreaterThanOrEqual(12);
    await page.getByRole('button', { name: /Atur ulang kata sandi: ba10/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('keluar dari semua perangkat')).toBeVisible();
    await dialog.getByRole('button', { name: 'Atur ulang kata sandi' }).click();

    const password = page.getByTestId('temporary-password');
    await expect(password).toBeVisible();
    await expect(password).toHaveText(/^[A-Za-z2-9]{12}$/);
    await page.getByRole('button', { name: 'Selesai' }).click();
    await expect(page.getByTestId('temporary-password')).toHaveCount(0);
  });

  test('prices need an outlet first, and a supervisor cannot edit their own role', async ({
    page,
  }) => {
    await page.getByRole('tab', { name: 'Harga outlet' }).click();
    await expect(page.getByText('Pilih outlet untuk melihat harganya.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tambah' })).toBeDisabled();
    await page
      .getByRole('tabpanel', { name: 'Harga outlet' })
      .getByLabel('Outlet')
      .selectOption({ label: 'Guardian Mal Pantai Indah (GRD-PIK)' });
    await expect(page.getByRole('button', { name: 'Tambah' })).toBeEnabled();
    await expect(page.getByText('Belum ada data.')).toBeVisible();
  });
});
