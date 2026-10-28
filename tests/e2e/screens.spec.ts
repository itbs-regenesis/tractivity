import { expectNoA11yViolations } from './a11y';
import { startAs } from './auth-helpers';
import { expect, test } from './fixtures';
import { dialog } from './ui-helpers';

// The menu behind "Lainnya", the compact filter row, and the friendly error pages.

test.describe('the Lainnya menu (phone and tablet)', () => {
  test.skip(({ isMobile }) => !isMobile, 'the bottom bar only exists on phones and tablets');

  test('closes itself after a menu entry is chosen', async ({ page }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor');
    await page.getByRole('button', { name: 'Lainnya' }).click();
    await expect(dialog(page)).toBeVisible();
    await dialog(page).getByRole('link', { name: 'Data master' }).click();
    await expect(page).toHaveURL(/\/dasbor\/master$/);
    await expect(dialog(page)).toHaveCount(0);
  });

  test('closes on Esc, and when the browser goes back', async ({ page }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor');
    await page.getByRole('link', { name: 'Capaian' }).click();
    await expect(page).toHaveURL(/\/dasbor\/capaian$/);

    await page.getByRole('button', { name: 'Lainnya' }).click();
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);

    await page.getByRole('button', { name: 'Lainnya' }).click();
    await expect(dialog(page)).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/dasbor$/);
    await expect(dialog(page)).toHaveCount(0);
  });
});

test.describe('the filter row (Manager)', () => {
  test('is one compact line with chips and a Filter button, and applies from a sheet or popover', async ({
    page,
  }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor');
    const row = page.getByRole('region', { name: 'Saring data' });
    await expect(row).toBeVisible();
    for (const chip of ['Bulan ini', 'Semua wilayah', 'Semua outlet', 'Semua BA']) {
      await expect(row.getByText(chip, { exact: true })).toBeVisible();
    }
    const box = await row.boundingBox();
    expect(box?.height ?? 999, 'the row is a single line').toBeLessThanOrEqual(64);

    await row.getByRole('button', { name: /^Filter/ }).click();
    const panel = dialog(page);
    await expect(panel).toBeVisible();
    await panel.getByLabel('Wilayah').selectOption({ index: 1 });
    const regionName = await panel.getByLabel('Wilayah').locator('option:checked').textContent();
    await panel.getByRole('button', { name: 'Terapkan' }).click();
    await expect(dialog(page)).toHaveCount(0);

    // it is in the address, shows as a chip and is counted on the button
    await expect(page).toHaveURL(/region=/);
    await expect(row.getByText(regionName ?? '', { exact: true })).toBeVisible();
    await expect(row.getByRole('button', { name: /1 filter aktif/ })).toBeVisible();

    // and survives a reload
    await page.reload();
    await expect(
      page.getByRole('region', { name: 'Saring data' }).getByText(regionName ?? ''),
    ).toBeVisible();

    await page
      .getByRole('region', { name: 'Saring data' })
      .getByRole('button', { name: /^Filter/ })
      .click();
    await dialog(page).getByRole('button', { name: 'Atur ulang' }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page).not.toHaveURL(/region=/);
    await expect(row.getByText('Semua wilayah', { exact: true })).toBeVisible();
  });

  test('Esc closes the panel and focus goes back to the button', async ({ page }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/penjualan');
    const button = page
      .getByRole('region', { name: 'Saring data' })
      .getByRole('button', { name: /^Filter/ });
    await button.click();
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(button).toBeFocused();
  });
});

test.describe('error pages', () => {
  test('a page that does not exist says so, with a button that suits who is asking', async ({
    page,
  }, info) => {
    // somebody who is not signed in is offered the sign in page
    const missing = await page.goto('/halaman-yang-tidak-ada');
    expect(missing?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: 'Halaman tidak ditemukan' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ke halaman masuk' })).toHaveAttribute(
      'href',
      '/login',
    );
    await expectNoA11yViolations(page, '404 for a visitor');

    await startAs(page, info, 'baView');
    await page.goto('/halaman-yang-tidak-ada');
    await expect(page.getByRole('link', { name: 'Ke Hari Ini' })).toHaveAttribute('href', '/ba');

    await page.context().clearCookies();
    await startAs(page, info, 'manager');
    await page.goto('/halaman-yang-tidak-ada');
    await expect(page.getByRole('link', { name: 'Ke dasbor' })).toHaveAttribute('href', '/dasbor');
  });

  test('a failing page shows a code to report, never the stack, and can try again', async ({
    page,
    problems,
  }, info) => {
    await startAs(page, info, 'baView');
    await page.goto('/uji-galat');
    await expect(page.getByRole('heading', { name: 'Terjadi kesalahan' })).toBeVisible();
    await expect(page.getByText('Kode kesalahan')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Salin kode' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Coba lagi' })).toBeVisible();
    const text = await page.locator('body').innerText();
    expect(text).not.toMatch(/deliberate failure|at \w+ \(|\.tsx?:\d+/);
    await expectNoA11yViolations(page, 'error page');
    problems.length = 0; // the browser logs the 500 of the page that failed on purpose
  });

  test('only the part that failed is replaced: the bars and the navigation stay', async ({
    page,
    problems,
  }, info) => {
    await startAs(page, info, 'baView');
    await page.goto('/ba/uji-galat');
    await expect(page.getByRole('heading', { name: 'Bagian ini gagal dimuat' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Navigasi utama' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Coba lagi' })).toBeVisible();

    await page.context().clearCookies();
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/uji-galat');
    await expect(page.getByRole('heading', { name: 'Bagian ini gagal dimuat' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Capaian' }).first()).toBeVisible();
    problems.length = 0; // React reports the errors of the pages that failed on purpose
  });

  test('the outage page waits and goes back by itself when the service answers', async ({
    page,
    problems,
  }) => {
    test.setTimeout(60_000);
    await page.route('**/api/ready', (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: '{"status":"not_ready"}',
      }),
    );
    await page.goto('/gangguan');
    await expect(page.getByRole('heading', { name: 'Layanan sedang gangguan' })).toBeVisible();
    await expect(page.getByText(/Memeriksa lagi dalam \d+ detik/)).toBeVisible();
    await expectNoA11yViolations(page, 'outage page');
    // while it still answers 503 the page stays; once it answers, the person is sent home
    await page.waitForTimeout(9_500);
    await expect(page).toHaveURL(/\/gangguan/);
    await page.unroute('**/api/ready');
    await expect(page).toHaveURL(/\/login/, { timeout: 15_000 });
    problems.length = 0; // the 503 answers that were made up for this test
  });

  test('the maintenance page and the offline page are clay too', async ({ page }) => {
    await page.goto('/pemeliharaan');
    await expect(page.getByRole('heading', { name: 'Sedang dalam pemeliharaan' })).toBeVisible();
    await expectNoA11yViolations(page, 'maintenance page');
    await page.goto('/~offline');
    await expect(page.getByRole('heading', { name: 'Kamu sedang offline' })).toBeVisible();
    await expectNoA11yViolations(page, 'offline page');
  });
});
