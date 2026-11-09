import type { Page } from '@playwright/test';
import { E2E_PASSWORD } from './accounts';
import { accountFor, currentCode, startAs } from './auth-helpers';
import { expect, test } from './fixtures';

async function password(page: Page, username: string) {
  await page.goto('/login');
  await page.getByLabel('Nama pengguna atau email').fill(username);
  await page.getByLabel('Kata sandi', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Masuk' }).click();
}

async function signOut(page: Page) {
  await page.goto('/dasbor/akun');
  await page.getByRole('button', { name: 'Keluar', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ya, keluar' }).click();
  await expect(page).toHaveURL(/\/login/);
}

test.describe('trusted device', () => {
  test('a remembered browser skips the code until it is revoked', async ({ page }, info) => {
    const username = accountFor(info, 'managerTrust');

    // the first time: password, code, and the box to remember this browser
    await password(page, username);
    await page.getByLabel('Kode').fill(currentCode());
    const remember = page.getByLabel(/Ingat perangkat ini \d+ hari/);
    await expect(remember).not.toBeChecked();
    await remember.check();
    await page.getByRole('button', { name: 'Verifikasi' }).click();
    await expect(page).toHaveURL(/\/dasbor$/);

    // signed out, the password alone is enough on this browser
    await signOut(page);
    await password(page, username);
    await expect(page).toHaveURL(/\/dasbor$/);

    // the account page lists it and it can be revoked
    await page.goto('/dasbor/akun');
    await expect(page.getByText('Perangkat tepercaya', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Cabut' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Ya, cabut' }).click();
    await expect(page.getByText('Belum ada perangkat tepercaya.')).toBeVisible();

    // so the code is asked again
    await signOut(page);
    await password(page, username);
    await expect(page.getByLabel('Kode')).toBeVisible();
  });

  test('without ticking the box nothing is remembered', async ({ page }, info) => {
    const username = accountFor(info, 'managerLogin');
    await password(page, username);
    await page.getByLabel('Kode').fill(currentCode(1));
    await page.getByRole('button', { name: 'Verifikasi' }).click();
    await expect(page).toHaveURL(/\/dasbor$/);
    const cookies = await page.context().cookies();
    expect(cookies.some((c) => c.name === 'tractivity_device')).toBe(false);
  });
});

test.describe('handing over an account', () => {
  test('the text for a new owner has the address, name and temporary password', async ({
    page,
    context,
  }, info) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await startAs(page, info, 'manager');
    const username = accountFor(info, 'baHandover');
    await page.goto('/dasbor/pengguna');
    await page.getByPlaceholder('Cari nama atau pengguna').fill(username);
    const row = page.getByRole('row').filter({ hasText: username });
    await row.getByRole('button', { name: /^Aksi lain untuk/ }).click();
    await page.getByRole('menuitem', { name: 'Reset kata sandi' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Reset kata sandi', exact: true })
      .click();

    const box = page.getByRole('dialog');
    await expect(box.getByRole('heading', { name: 'Kata sandi sementara' })).toBeVisible();
    await box.getByRole('button', { name: 'Salin petunjuk login' }).click();
    await expect(box.getByRole('button', { name: 'Petunjuk tersalin' })).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain(`Nama pengguna: ${username}`);
    expect(copied).toMatch(/Kata sandi sementara: \S+/);
    expect(copied).toContain('/login');
    expect(copied).toContain('Tractivity');
  });
});
