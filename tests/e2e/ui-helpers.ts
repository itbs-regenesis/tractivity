import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { E2E_PASSWORD } from './accounts';

/** Signs in through the real form, so the test gets a session of its own. */
export async function loginViaForm(page: Page, username: string, password = E2E_PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('Nama pengguna atau email').fill(username);
  await page.getByLabel('Kata sandi', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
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
 * they skip it the way a DA does when the customer prefers not to be recorded.
 */
export async function skipCustomer(page: Page) {
  await page.getByRole('button', { name: 'Lewati, pelanggan tidak berkenan' }).click();
}

/**
 * Chooses an option of the app's dropdown the way a person does: open it, pick a row from the
 * list. The dropdown is a combobox (a button with role combobox) that opens a listbox: a popover
 * on a wide screen, a sheet from the bottom on a phone. `option` is the text of the row, or its
 * position (0 is the first row, usually "all"). Returns the text of the chosen row.
 */
export async function pickOption(
  page: Page,
  field: Locator,
  option: string | RegExp | { index: number },
): Promise<string> {
  await field.click();
  const list = page.getByRole('listbox');
  await expect(list).toBeVisible();
  const row =
    typeof option === 'object' && 'index' in option
      ? list.getByRole('option').nth(option.index)
      : list.getByRole('option', { name: option });
  const text = ((await row.textContent()) ?? '').trim();
  await row.click();
  await expect(list).toBeHidden();
  return text;
}

/**
 * Chooses a month in the app's month field ("2026-11"): open the calendar, walk to the right year
 * with the year arrows when it is another one, press the month.
 */
export async function chooseMonth(page: Page, field: Locator, month: string): Promise<void> {
  await field.click();
  const target = page.locator(`[data-month="${month}"]`);
  const year = Number(month.slice(0, 4));
  for (let step = 0; step < 6 && !(await target.isVisible()); step++) {
    const shown = Number(
      ((await page.locator('[data-month]').first().getAttribute('data-month')) ?? month).slice(
        0,
        4,
      ),
    );
    await page
      .getByRole('button', { name: shown < year ? 'Tahun berikutnya' : 'Tahun sebelumnya' })
      .click();
  }
  await target.click();
}

/** The text of the row the dropdown currently shows (what a person reads on the button). */
export async function shownOption(field: Locator): Promise<string> {
  return ((await field.textContent()) ?? '').trim();
}
