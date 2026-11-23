import type { Page } from '@playwright/test';
import { E2E_NEW_PASSWORD, E2E_PASSWORD } from './accounts';
import { accountFor, startAs } from './auth-helpers';
import { expect, test } from './fixtures';

async function fillLogin(page: Page, username: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Nama pengguna atau email').fill(username);
  await page.getByLabel('Kata sandi', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
}

test.describe('sign in', () => {
  test('a DA signs in with a password and lands on Hari Ini', async ({ page }, info) => {
    await fillLogin(page, accountFor(info, 'baView'), E2E_PASSWORD);
    await expect(page).toHaveURL(/\/ba$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Halo,');
  });

  test('a wrong password says so in Indonesian and keeps the user on the form', async ({
    page,
  }, info) => {
    await fillLogin(page, accountFor(info, 'baView'), 'bukan-sandi-yang-benar');
    await expect(page.locator('p[role="alert"]')).toContainText('salah');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('five wrong passwords lock the account for a while', async ({ page }, info) => {
    const username = accountFor(info, 'baLock');
    for (let attempt = 0; attempt < 5; attempt++) {
      await fillLogin(page, username, `salah-sekali-${attempt}`);
      await expect(page.locator('p[role="alert"]')).toBeVisible();
    }
    // even the right password is refused now
    await fillLogin(page, username, E2E_PASSWORD);
    await expect(page.locator('p[role="alert"]')).toContainText('Terlalu banyak percobaan');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('a temporary password must be changed before anything else', async ({ page }, info) => {
    await fillLogin(page, accountFor(info, 'baForced'), E2E_PASSWORD);
    await expect(page).toHaveURL(/\/ganti-sandi$/);

    // other pages send the user back here until the change is done
    await page.goto('/ba');
    await expect(page).toHaveURL(/\/ganti-sandi$/);

    await page.getByLabel('Kata sandi saat ini').fill(E2E_PASSWORD);
    await page.getByLabel('Kata sandi baru', { exact: true }).fill('pendek');
    await page.getByLabel('Ulangi kata sandi baru').fill('pendek');
    await page.getByRole('button', { name: 'Simpan kata sandi' }).click();
    await expect(page.locator('p[role="alert"]')).toContainText('terlalu pendek');

    await page.getByLabel('Kata sandi saat ini').fill(E2E_PASSWORD);
    await page.getByLabel('Kata sandi baru', { exact: true }).fill(E2E_NEW_PASSWORD);
    await page.getByLabel('Ulangi kata sandi baru').fill(E2E_NEW_PASSWORD);
    await page.getByRole('button', { name: 'Simpan kata sandi' }).click();
    await expect(page).toHaveURL(/\/ba$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Halo,');
  });

  test('a Manager signs in with the username and password only, no code is asked', async ({
    page,
  }, info) => {
    await fillLogin(page, accountFor(info, 'managerLogin'), E2E_PASSWORD);
    await expect(page).toHaveURL(/\/dasbor$/);
    await expect(page.getByLabel('Kode')).toHaveCount(0);
  });
});

test.describe('who may see what', () => {
  test('a visitor without a session is sent to the sign in page', async ({ page }) => {
    for (const path of ['/ba', '/ba/jual', '/dasbor', '/dasbor/pengguna']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login/);
    }
  });

  test('a DA cannot open the dashboard, and the API says 403', async ({ page }, info) => {
    await startAs(page, info, 'baView');
    // a clear 403 page (not a silent redirect) with a button back to the DA's own home
    const page403 = await page.goto('/dasbor');
    expect(page403?.status()).toBe(403);
    await expect(
      page.getByRole('heading', { name: 'Kamu tidak punya akses ke halaman ini' }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Ke Hari Ini' }).click();
    await expect(page).toHaveURL(/\/ba$/);
    const response = await page.request.get('/api/v1/users');
    expect(response.status()).toBe(403);
  });

  test('signing out ends the session', async ({ page }, info) => {
    // its own session, so the ready made one other tests share stays valid
    await fillLogin(page, accountFor(info, 'baView'), E2E_PASSWORD);
    await expect(page).toHaveURL(/\/ba$/);
    await page.goto('/ba/akun');
    await page.getByRole('button', { name: 'Keluar', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Ya, keluar' }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto('/ba');
    await expect(page).toHaveURL(/\/login/);
  });
});
