import type { Page } from '@playwright/test';
import { ensureDayOpen, startAs } from './auth-helpers';
import { expect, test } from './fixtures';

test.use({ reducedMotion: 'reduce' });

/** Longest transition or animation time, in seconds, among the elements matching a selector. */
const longestMotion = (page: Page, selector: string) =>
  page.evaluate((sel) => {
    const seconds = (list: string) =>
      Math.max(0, ...list.split(',').map((part) => Number.parseFloat(part) || 0));
    let longest = 0;
    for (const el of document.querySelectorAll(sel)) {
      for (const pseudo of [null, '::before', '::after'] as const) {
        const style = getComputedStyle(el, pseudo);
        longest = Math.max(
          longest,
          seconds(style.transitionDuration) + seconds(style.transitionDelay),
          seconds(style.animationDuration) + seconds(style.animationDelay),
        );
      }
    }
    return longest;
  }, selector);

test.describe('prefers-reduced-motion', () => {
  test('buttons, cards and the page do not animate', async ({ page }, info) => {
    await startAs(page, info, 'baView');
    await ensureDayOpen(page.request);
    for (const path of ['/ba', '/ba/jual', '/ba/performa']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      for (const selector of ['button', 'a', '.clay', '.clay-interactive', 'main', 'main > *']) {
        const longest = await longestMotion(page, selector);
        expect(longest, `${path}: ${selector}`).toBeLessThanOrEqual(0.011);
      }
    }
  });

  test('a dialog appears and disappears at once', async ({ page }, info) => {
    await startAs(page, info, 'baView');
    await page.goto('/ba/akun');
    await page.getByRole('button', { name: 'Keluar', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    expect(
      await longestMotion(page, '[role="dialog"], [data-slot="dialog-overlay"]'),
    ).toBeLessThanOrEqual(0.011);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden({ timeout: 500 });
  });

  test('the theme changes without a transition', async ({ page }, info) => {
    await startAs(page, info, 'baView');
    await page.goto('/ba/akun');
    await page
      .getByRole('button', { name: /tema|terang|gelap|sistem/i })
      .first()
      .click();
    const changing = await page.evaluate(() =>
      document.documentElement.classList.contains('theme-changing'),
    );
    expect(changing).toBe(false);
  });

  test('the loading skeleton does not pulse', async ({ page }, info) => {
    await startAs(page, info, 'manager');
    await page.route('**/api/v1/analytics/**', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await route.continue();
    });
    await page.goto('/dasbor');
    await expect(page.locator('[data-slot="skeleton"]').first()).toBeVisible();
    expect(await longestMotion(page, '[data-slot="skeleton"]')).toBeLessThanOrEqual(0.011);
  });
});
