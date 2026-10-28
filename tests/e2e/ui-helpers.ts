import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { E2E_PASSWORD } from './accounts';

/** Signs in through the real form, so the test gets a session of its own. */
export async function loginViaForm(page: Page, username: string, password = E2E_PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('Nama pengguna atau email').fill(username);
  await page.getByLabel('Kata sandi', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Masuk' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** The confirm dialog (a sheet on a phone, a dialog on a wide screen). */
export const dialog = (page: Page) => page.getByRole('dialog');
