import type { Page } from '@playwright/test';
import { E2E_NEW_PASSWORD, E2E_PASSWORD } from './accounts';
import { accountFor, currentCode, startAs } from './auth-helpers';
import { expect, test } from './fixtures';

async function fillLogin(page: Page, username: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Nama pengguna atau email').fill(username);
  await page.getByLabel('Kata sandi', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Masuk' }).click();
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

  test('a Manager needs the code from the authenticator after the password', async ({
    page,
  }, info) => {
    await fillLogin(page, accountFor(info, 'managerLogin'), E2E_PASSWORD);
    await expect(page.getByLabel('Kode')).toBeVisible();

    await page.getByLabel('Kode').fill('000000');
    await page.getByRole('button', { name: 'Verifikasi' }).click();
    await expect(page.locator('p[role="alert"]')).toContainText('Kode salah');

    await page.getByLabel('Kode').fill(currentCode());
    await page.getByRole('button', { name: 'Verifikasi' }).click();
    await expect(page).toHaveURL(/\/dasbor$/);
  });

  test('a supervisor without two factor is taken to switch it on first', async ({ page }, info) => {
    await fillLogin(page, accountFor(info, 'spvNew'), E2E_PASSWORD);
    await expect(page).toHaveURL(/\/aktifkan-2fa$/);
    await page.goto('/dasbor');
    await expect(page).toHaveURL(/\/aktifkan-2fa$/);

    // the secret is shown for typing into an authenticator; compute the code the way it would
    // four steps: install, scan, enter the first code, keep the recovery codes
    await expect(page.getByText('Langkah 1 dari 4')).toBeVisible();
    await page.getByRole('button', { name: 'Aplikasi sudah terpasang' }).click();

    await expect(page.getByText('Langkah 2 dari 4')).toBeVisible();
    const secret = (await page.locator('p.select-all').textContent())?.trim();
    expect(secret).toMatch(/^[A-Z2-7]{16,}$/);
    await page.getByRole('button', { name: 'Sudah terpindai' }).click();

    // back and forth does not make a second secret
    await expect(page.getByText('Langkah 3 dari 4')).toBeVisible();
    await page.getByRole('button', { name: 'Kembali' }).click();
    await expect(page.locator('p.select-all')).toHaveText(secret as string);
    await page.getByRole('button', { name: 'Sudah terpindai' }).click();

    const { totpAt } = await import('../../src/server/auth/totp');
    await page
      .getByLabel('Masukkan 6 angka yang tampil di aplikasi')
      .fill(totpAt(secret as string, Date.now()));
    await page.getByRole('button', { name: 'Aktifkan' }).click();

    await expect(page.getByText('Langkah 4 dari 4')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Simpan kode pemulihan' })).toBeVisible();
    await expect(page.locator('ul.font-mono li')).toHaveCount(8);

    // the codes can be saved as a file; the way out stays shut until it is confirmed
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Unduh' }).click();
    const file = await (await download).path();
    const { readFileSync } = await import('node:fs');
    const text = readFileSync(file, 'utf8');
    const shown = await page.locator('ul.font-mono li').allTextContents();
    for (const code of shown) expect(text).toContain(code);

    const finish = page.getByRole('button', { name: 'Selesai' });
    await expect(finish).toBeDisabled();
    await page.getByLabel('Saya sudah menyimpan kode pemulihan di tempat aman').check();
    await expect(finish).toBeEnabled();
    await finish.click();
    await expect(page).toHaveURL(/\/dasbor$/);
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
