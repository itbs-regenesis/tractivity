import type { Page } from '@playwright/test';
import { startAs } from './auth-helpers';
import { expect, test } from './fixtures';

// R5: a Manager imports a Guardian report from the screen: upload, columns, names, finish. The file
// is built here (semicolons, a title block above the header, dates as dd/mm/yyyy, a total line), so
// it is the kind of file the parser had to be made tolerant for.
/**
 * Picks the file. The page may not have taken over its controls yet (hydration), in which case the
 * choice is lost and the upload button stays off: try again until the button is on.
 */
async function choose(page: Page, name: string, text: string) {
  await expect(async () => {
    await page.locator('input[type="file"]').setInputFiles({
      name,
      mimeType: 'text/csv',
      buffer: Buffer.from(text, 'utf8'),
    });
    await expect(page.getByRole('button', { name: 'Unggah', exact: true })).toBeEnabled({
      timeout: 1_000,
    });
  }).toPass({ timeout: 20_000 });
}

test.describe('importing a Guardian report from the screen', () => {
  test('upload, map the columns, match the names and finish', async ({ page }, info) => {
    test.setTimeout(90_000);
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/verifikasi');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // the screen offers the month before the current one first
    const earlier = new Date();
    earlier.setDate(1);
    earlier.setMonth(earlier.getMonth() - 1);
    const day = `15/${String(earlier.getMonth() + 1).padStart(2, '0')}/${earlier.getFullYear()}`;
    const csv = [
      'LAPORAN PENJUALAN PER TOKO;;;',
      'PT Contoh Ritel;;;',
      ';;;',
      'Nama Toko;Nama Produk;Qty Terjual;Tanggal',
      `GUARD TOKO E2E SATU;SERUM E2E A;12;${day}`,
      `GUARD TOKO E2E SATU;SERUM E2E B;8;${day}`,
      'TOTAL;;20;',
    ].join('\r\n');
    await choose(page, 'laporan-guardian.csv', csv);
    await page.getByRole('button', { name: 'Unggah', exact: true }).click();

    // the columns are found by the header, below the title block
    await expect(page.getByText('Pratinjau berkas')).toBeVisible();
    await page.getByRole('button', { name: 'Lanjut', exact: true }).click();

    // the names do not match the master data: the screen says so and still lets the report finish
    await expect(page.getByRole('heading', { name: 'Pencocokan nama' })).toBeVisible();
    await expect(page.getByText(/baris belum cocok/)).toBeVisible();
    await expect(page.getByText(/baris total/)).toBeVisible();
    await page.getByRole('button', { name: 'Selesaikan dan rekonsiliasi' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Ya, selesaikan' }).click();

    await expect(page.getByText(/sekarang Final/)).toBeVisible();
  });

  test('says what was looked for when no line belongs to the month', async ({ page }, info) => {
    test.setTimeout(90_000);
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/verifikasi');
    const csv = [
      'Nama Toko;Nama Produk;Qty Terjual;Tanggal',
      'GUARD TOKO E2E SATU;SERUM E2E A;12;05/01/2020',
    ].join('\r\n');
    await choose(page, 'lama.csv', csv);
    await page.getByRole('button', { name: 'Unggah', exact: true }).click();
    await expect(page.getByText('Pratinjau berkas')).toBeVisible();
    await page.getByRole('button', { name: 'Lanjut', exact: true }).click();
    const note = page.getByRole('alert').filter({ hasText: 'Tidak ada baris yang masuk hitungan' });
    await expect(note).toContainText('untuk bulan');
    await expect(note).toContainText('2020-01');
  });
});
