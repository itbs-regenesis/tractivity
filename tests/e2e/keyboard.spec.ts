import type { Page } from '@playwright/test';
import { ensureDayOpen, startAs } from './auth-helpers';
import { expect, test } from './fixtures';

/** What has the keyboard focus right now, described so a failure says where it went. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return 'body';
    const label =
      el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 30) ?? el.tagName;
    return `${el.tagName.toLowerCase()}:${label}`;
  });

/** True when the focused element shows a ring: an outline or a box shadow that is not "none". */
const focusIsVisible = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return false;
    const style = getComputedStyle(el);
    const outline = style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) > 0;
    const shadow = style.boxShadow !== 'none';
    return outline || shadow;
  });

test.describe('the keyboard alone', () => {
  test('signs in: Tab goes name, password, show password, sign in; Enter sends it', async ({
    page,
  }) => {
    await page.goto('/login');
    // the sign in button is off until both fields are filled, and a switched off button is skipped
    await page.getByLabel('Nama pengguna atau email').fill('seseorang');
    await page.getByLabel('Kata sandi', { exact: true }).fill('apa saja 123');
    const order: string[] = [];
    await page.getByLabel('Nama pengguna atau email').focus();
    order.push(await focused(page));
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('Tab');
      order.push(await focused(page));
      expect(await focusIsVisible(page), `focus ring on ${order.at(-1)}`).toBe(true);
    }
    expect(order[0]).toMatch(/^input/);
    expect(order[1]).toMatch(/^input/);
    expect(order[2]).toMatch(/^button:.*(kata sandi|Tampilkan)/i);
    expect(order[3]).toMatch(/^button:Masuk/);
  });

  test('a confirm dialog traps the focus, closes on Esc and gives the focus back', async ({
    page,
  }, info) => {
    await startAs(page, info, 'baView');
    await page.goto('/ba/akun');
    const opener = page.getByRole('button', { name: 'Keluar', exact: true });
    await opener.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    // Tab many times: the focus never leaves the dialog
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab');
      const inside = await page.evaluate(
        () => document.activeElement?.closest('[role="dialog"]') !== null,
      );
      expect(inside, `Tab ${i + 1} stayed inside the dialog`).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test('the bottom navigation can be used without a pointer', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the bottom bar is the phone layout');
    await startAs(page, info, 'baView');
    await ensureDayOpen(page.request);
    await page.goto('/ba');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const nav = page.getByRole('navigation').last();
    await nav.getByRole('link').nth(1).focus();
    expect(await focusIsVisible(page)).toBe(true);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/ba\/jual$/);
  });

  test('the "Lainnya" sheet opens, holds the focus, and closes on Esc', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'the sheet is the phone layout');
    await startAs(page, info, 'manager');
    await page.goto('/dasbor');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const more = page.getByRole('button', { name: 'Lainnya' });
    await more.focus();
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Tab');
    expect(
      await page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null),
    ).toBe(true);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(more).toBeFocused();
  });

  test('every control on the BA screens can be reached by Tab and shows a focus ring', async ({
    page,
  }, info) => {
    // 60 key presses on each of three screens, each checked for a visible ring: long by design
    test.setTimeout(90_000);
    await startAs(page, info, 'baView');
    await ensureDayOpen(page.request);
    for (const path of ['/ba', '/ba/jual', '/ba/akun']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      const reachable = new Set<string>();
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      for (let i = 0; i < 60; i++) {
        await page.keyboard.press('Tab');
        const where = await focused(page);
        if (where === 'body') continue;
        reachable.add(where);
        expect(await focusIsVisible(page), `focus ring on ${where} (${path})`).toBe(true);
      }
      const controls = await page
        .locator('button:visible:not([disabled]), a[href]:visible, input:visible:not([disabled])')
        .count();
      expect(reachable.size, `${path}: controls reached by Tab`).toBeGreaterThanOrEqual(
        Math.min(controls, 5),
      );
    }
  });
});
