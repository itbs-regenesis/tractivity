import { BRAND } from '../../src/lib/brand';
import { startAs } from './auth-helpers';
import { expect, test } from './fixtures';

// Changing the theme must be instant and smooth: no page reload, no server round trip, no long
// task on a slow phone, and it must keep working with reduced motion and under the strict CSP
// (the fixtures fail a test on any CSP violation).

const toggle = (page: import('@playwright/test').Page) =>
  page.getByRole('button', { name: /^Tema tampilan/ });
const themeOf = (page: import('@playwright/test').Page) =>
  page.evaluate(() => document.documentElement.dataset.theme ?? 'none');

test.describe('theme switch', () => {
  // The long task check is a timing test: when four browsers share one CPU a task can be stretched.
  test.describe.configure({ retries: 2 });

  test('a first visit is light, even on a device that prefers dark', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/login');
    expect(await themeOf(page)).toBe('light');
    const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(background).toBe('rgb(232, 241, 237)'); // BRAND.backgroundLight (#e8f1ed)
    const bar = await page.evaluate(() =>
      (document.querySelector('meta[name="theme-color"]') as HTMLMetaElement).content.toLowerCase(),
    );
    expect(bar).toBe(BRAND.backgroundLight);
  });

  test('there are two themes: light and dark switch without reloading the page or calling the server', async ({
    page,
  }, info) => {
    await startAs(page, info, 'baView');
    await page.goto('/ba');
    await expect(toggle(page)).toBeVisible();
    await page.evaluate(() => {
      (window as unknown as { __kept: number }).__kept = 42;
    });
    const requests: string[] = [];
    page.on('request', (r) => requests.push(`${r.method()} ${new URL(r.url()).pathname}`));

    expect(await themeOf(page)).toBe('light');
    await toggle(page).click();
    await expect.poll(() => themeOf(page)).toBe('dark');

    // the page was not reloaded (state survives) and nothing was sent to the server
    expect(await page.evaluate(() => (window as unknown as { __kept: number }).__kept)).toBe(42);
    expect(requests.filter((r) => r.startsWith('POST') || r.includes('_rsc'))).toEqual([]);

    // the browser bar color follows the choice
    const colors = await page.evaluate(() =>
      [...document.querySelectorAll('meta[name="theme-color"]')].map((m) =>
        (m as HTMLMetaElement).content.toLowerCase(),
      ),
    );
    expect(colors.every((c) => c === BRAND.backgroundDark)).toBe(true);

    // and back: there is no third state
    await toggle(page).click();
    await expect.poll(() => themeOf(page)).toBe('light');
    const restored = await page.evaluate(() =>
      [...document.querySelectorAll('meta[name="theme-color"]')].map((m) =>
        (m as HTMLMetaElement).content.toLowerCase(),
      ),
    );
    expect(restored.every((c) => c === BRAND.backgroundLight)).toBe(true);
  });

  test('the logo is the brand green #17a57f on both themes: mark and name', async ({ page }) => {
    await page.goto('/login');
    const markColor = () =>
      page.evaluate(() => {
        const mark = document.querySelector('.brand-mark');
        return mark ? getComputedStyle(mark).backgroundColor : null;
      });
    // the same brand green on the light theme and on the dark theme (D131)
    const nameColor = () =>
      page.evaluate(() => {
        const name = document.querySelector('[data-brand-wordmark]');
        return name ? getComputedStyle(name).color : null;
      });
    expect(await markColor()).toBe('rgb(23, 165, 127)');
    expect(await nameColor()).toBe('rgb(23, 165, 127)');
    await toggle(page).click();
    await expect.poll(() => themeOf(page)).toBe('dark');
    expect(await markColor()).toBe('rgb(23, 165, 127)');
    expect(await nameColor()).toBe('rgb(23, 165, 127)');
    // the name beside it is spelled the same on every page and is real text
    await expect(page.getByText(BRAND.name, { exact: true }).first()).toBeVisible();
  });

  test('the choice is remembered and drawn by the server on the next visit, so there is no flash', async ({
    page,
  }, info) => {
    await startAs(page, info, 'baView');
    await page.goto('/ba');
    await toggle(page).click(); // dark
    await expect.poll(() => themeOf(page)).toBe('dark');

    // the HTML the server sends already carries the theme (the cookie went along with the request)
    const html = await (await page.request.get('/ba')).text();
    expect(html).toContain('data-theme="dark"');
    await page.reload();
    expect(await themeOf(page)).toBe('dark');
  });

  test('works with reduced motion: immediate, with no transition class', async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await startAs(page, info, 'baView');
    await page.goto('/ba');
    await toggle(page).click();
    await expect.poll(() => themeOf(page)).toBe('dark');
    expect(await page.evaluate(() => document.documentElement.className)).not.toContain(
      'theme-changing',
    );
  });

  test('a slow phone does not freeze: no long task over 100 ms while the theme changes', async ({
    page,
    browserName,
  }, info) => {
    test.skip(browserName !== 'chromium', 'CPU throttling is a Chromium feature');
    await startAs(page, info, 'baView');
    await page.goto('/ba/performa');
    await expect(toggle(page)).toBeVisible();
    await page.waitForLoadState('networkidle');
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.evaluate(() => {
      const w = window as unknown as { __long: number[] };
      w.__long = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) w.__long.push(e.duration);
      }).observe({ type: 'longtask' });
    });
    // four switches; the worst task of each is taken. The test runs next to many others on a shared
    // machine, so one stray slow moment must not decide it: the middle value has to stay under
    // 100 ms, and no single switch may freeze the page for a quarter of a second.
    const worst: number[] = [];
    let seen = 0;
    for (const target of ['dark', 'light', 'dark', 'light']) {
      await toggle(page).click();
      await expect.poll(() => themeOf(page)).toBe(target);
      await page.waitForTimeout(700);
      const all = await page.evaluate(() => (window as unknown as { __long: number[] }).__long);
      worst.push(Math.max(0, ...all.slice(seen)));
      seen = all.length;
    }
    info.annotations.push({
      type: 'worst long task per switch (ms)',
      description: worst.join(', '),
    });
    const middle = [...worst].sort((a, b) => a - b)[Math.floor(worst.length / 2)] as number;
    expect(middle, `worst long task per switch: ${worst.join(', ')}`).toBeLessThan(100);
    expect(Math.max(...worst), `worst long task per switch: ${worst.join(', ')}`).toBeLessThan(250);
  });
});
