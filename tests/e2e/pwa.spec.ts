import { startAs } from './auth-helpers';
import { allowOfflineNoise, expect, test } from './fixtures';

test.describe('PWA', () => {
  test('links the manifest and serves the worker with root scope', async ({ page, request }) => {
    await page.goto('/login');
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      'href',
      '/manifest.webmanifest',
    );

    const sw = await request.get('/serwist/sw.js');
    expect(sw.status()).toBe(200);
    expect(sw.headers()['content-type']).toContain('javascript');
    expect(sw.headers()['service-worker-allowed']).toBe('/');
  });

  test('registers a worker that controls the whole origin', async ({ page }) => {
    await page.goto('/login');
    const scope = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return registration.scope;
    });
    expect(scope).toBe(`${new URL(page.url()).origin}/`);
  });

  test('shows the offline page for the account page, which is never stored', async ({
    page,
    context,
    problems,
  }, info) => {
    await startAs(page, info, 'baView');
    await page.goto('/ba/akun');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
      .toBe(true);

    await context.setOffline(true);
    await page.goto('/ba/akun').catch(() => {
      // Chromium may report the offline navigation as failed even when the worker answered.
    });
    await expect(page.getByRole('heading', { name: 'Kamu sedang offline' })).toBeVisible();

    // the page that shows the person was never stored, so none of it can appear from cache
    await expect(page.getByText('Profil')).toHaveCount(0);

    await context.setOffline(false);
    allowOfflineNoise(problems);
  });

  test('stores only build assets and the DA shell, never API responses or other pages', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();

    const cached = await page.evaluate(async () => {
      const urls: string[] = [];
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const request of await cache.keys()) urls.push(new URL(request.url).pathname);
      }
      return urls;
    });

    expect(cached.length).toBeGreaterThan(0);
    for (const path of cached) {
      // build assets, the offline page, the app's own icons and fonts (public, the same for everyone)
      const allowed =
        path.startsWith('/_next/static/') ||
        // the DA offline shell: six documents that are the same for everyone (D155)
        ['/ba', '/ba/mulai', '/ba/jual', '/ba/traffic', '/ba/selesai', '/ba/riwayat'].includes(
          path,
        ) ||
        path.startsWith('/icons/') ||
        path.startsWith('/fonts/') ||
        path === '/favicon.ico' ||
        path === '/~offline';
      expect(allowed, `unexpected cached URL: ${path}`).toBe(true);
    }
    expect(cached).toContain('/~offline');
  });
});
