import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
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

/**
 * Shows the app in a theme the way a person does: the theme is a cookie the server reads (there is
 * no "follow the system" mode any more, D96), so it is set before the first page load.
 */
export async function setScheme(page: Page, scheme: 'light' | 'dark') {
  const baseURL = test.info().project.use.baseURL as string;
  await page.context().addCookies([{ name: 'theme', value: scheme, url: baseURL }]);
}

/**
 * A sale starts with a question about the customer (D99). Most tests are about something else, so
 * they skip it the way a BA does when the customer prefers not to be recorded.
 */
export async function skipCustomer(page: Page) {
  await page.getByRole('button', { name: 'Lewati, pelanggan tidak berkenan' }).click();
}
