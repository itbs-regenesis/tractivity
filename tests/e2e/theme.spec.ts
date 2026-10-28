import { BRAND } from '../../src/lib/brand';
import { startAs } from './auth-helpers';
import { expect, test } from './fixtures';

// Changing the theme must be instant and smooth: no page reload, no server round trip, no long
// task on a slow phone, and it must keep working with reduced motion and under the strict CSP
// (the fixtures fail a test on any CSP violation).

const toggle = (page: import('@playwright/test').Page) =>
  page.getByRole('button', { name: /^Tema tampilan/ });
const themeOf = (page: import('@playwright/test').Page) =>
  page.evaluate(() => document.documentElement.dataset.theme ?? 'system');

test.describe('theme switch', () => {
  // The long task check is a timing test: when four browsers share one CPU a task can be stretched.
  test.describe.configure({ retries: 2 });

  test('cycles system, light, dark without reloading the page or calling the server', async ({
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

    expect(await themeOf(page)).toBe('system');
    await toggle(page).click();
    await expect.poll(() => themeOf(page)).toBe('light');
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

    // back to the system choice restores the original tags
    await toggle(page).click();
    await expect.poll(() => themeOf(page)).toBe('system');
    const restored = await page.evaluate(() =>
      [...document.querySelectorAll('meta[name="theme-color"]')].map((m) =>
        (m as HTMLMetaElement).content.toLowerCase(),
      ),
    );
    expect(restored).toContain(BRAND.backgroundLight);
    expect(restored).toContain(BRAND.backgroundDark);
  });

  test('the choice is remembered and drawn by the server on the next visit, so there is no flash', async ({
    page,
  }, info) => {
    await startAs(page, info, 'baView');
    await page.goto('/ba');
    await toggle(page).click(); // light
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
    await expect.poll(() => themeOf(page)).toBe('light');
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
    await toggle(page).click();
    await expect.poll(() => themeOf(page)).toBe('light');
    await page.waitForTimeout(700);
    await toggle(page).click();
    await expect.poll(() => themeOf(page)).toBe('dark');
    await page.waitForTimeout(700);
    const long = await page.evaluate(() => (window as unknown as { __long: number[] }).__long);
    info.annotations.push({ type: 'long tasks (ms)', description: long.join(', ') || 'none' });
    expect(Math.max(0, ...long), `long tasks while switching: ${long.join(', ')}`).toBeLessThan(
      100,
    );
  });
});
