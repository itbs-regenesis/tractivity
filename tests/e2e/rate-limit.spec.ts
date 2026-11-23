import { accountFor, startAs } from './auth-helpers';
import { expect, test } from './fixtures';

const refusal = (seconds: number) => ({
  status: 429,
  headers: { 'retry-after': String(seconds), 'content-type': 'application/json' },
  body: JSON.stringify({
    code: 'RATE_LIMITED',
    message: `Terlalu banyak permintaan. Coba lagi dalam ${seconds} detik.`,
    details: { retryAfterSeconds: seconds, retryAfterMinutes: 1 },
    requestId: 'uji-429',
  }),
});

test.describe('too many requests', () => {
  test('the person is told once, the button rests with a countdown, then works again', async ({
    page,
  }, info) => {
    await page.route('**/api/v1/auth/login', (route) => route.fulfill(refusal(4)));
    await page.goto('/login');
    await page.getByLabel('Nama pengguna atau email').fill(accountFor(info, 'baView'));
    await page.getByLabel('Kata sandi', { exact: true }).fill('apa saja');
    const submit = page.getByRole('button', { name: /^(Masuk|Tunggu \d+ dtk)$/ });
    await submit.click();

    // a notice with the wait, and the button says how long and cannot be pressed
    const notice = page.getByRole('region', { name: 'Pemberitahuan' });
    await expect(notice.getByText('Terlalu banyak permintaan').first()).toBeVisible();
    await expect(notice).toContainText(/\d+ detik/);
    await expect(page.getByRole('button', { name: /^Tunggu \d+ dtk$/ })).toBeDisabled();

    // when the wait is over the button says "Masuk" again, and works once the password is typed again
    await expect(page.getByRole('button', { name: 'Masuk', exact: true })).toBeVisible({
      timeout: 8_000,
    });
    await page.getByLabel('Kata sandi', { exact: true }).fill('apa saja');
    await expect(page.getByRole('button', { name: 'Masuk', exact: true })).toBeEnabled();
  });

  test('a download that is refused says so and the buttons rest', async ({ page }, info) => {
    await startAs(page, info, 'manager');
    await page.route('**/api/v1/exports/**', (route) => route.fulfill(refusal(5)));
    await page.goto('/dasbor');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.getByRole('button', { name: /^Ekspor/ }).click();
    await page.getByRole('menuitem', { name: 'CSV' }).first().click();
    await expect(page.getByRole('region', { name: 'Pemberitahuan' })).toContainText(
      /Coba lagi dalam \d+ detik/,
    );
    await expect(page.getByRole('button', { name: /^Tunggu \d+ dtk$/ }).first()).toBeDisabled();
  });
});
