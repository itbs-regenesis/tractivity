import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

const isMobile = (name: string) => name === 'mobile';

// Edge case 15 (docs/EDGE_CASES.md): the smallest supported phone is 320 px wide.
test.describe('320 px screens', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  for (const path of ['/', '/ba', '/spv']) {
    test(`${path} has no horizontal page scroll`, async ({ page }) => {
      await page.goto(path);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test('all five BA tabs stay visible and at least 48px tall', async ({ page }) => {
    await page.goto('/ba');
    const nav = page.getByRole('navigation', { name: 'Navigasi utama' });
    for (const label of ['Beranda', 'Jual', 'Stok', 'Riwayat', 'Akun']) {
      const item = nav.getByText(label, { exact: true });
      await expect(item).toBeVisible();
      const box = await item.boundingBox();
      expect((box?.x ?? -1) + (box?.width ?? 0)).toBeLessThanOrEqual(320);
    }
    const first = await nav.getByRole('link').first().boundingBox();
    expect(first?.height ?? 0).toBeGreaterThanOrEqual(48);
  });
});

test.describe('entry page', () => {
  test('offers both views', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Pilih tampilan' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Beauty Advisor' })).toHaveAttribute('href', '/ba');
    await expect(page.getByRole('link', { name: 'Supervisor' })).toHaveAttribute('href', '/spv');
  });
});

test.describe('BA shell', () => {
  test('renders the bottom navigation with Beranda active', async ({ page }) => {
    await page.goto('/ba');
    await expect(page.getByRole('heading', { name: 'Beranda', level: 1 })).toBeVisible();

    const nav = page.getByRole('navigation', { name: 'Navigasi utama' });
    await expect(nav).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Beranda' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    for (const label of ['Jual', 'Stok', 'Riwayat', 'Akun']) {
      await expect(nav.getByText(label, { exact: true })).toBeVisible();
    }
  });

  test('bottom navigation targets are at least 48px', async ({ page }) => {
    await page.goto('/ba');
    const home = page.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('link');
    const box = await home.first().boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
  });
});

test.describe('supervisor shell', () => {
  test('uses a sidebar on desktop and a bottom bar on phones', async ({ page }, info) => {
    await page.goto('/spv');
    await expect(page.getByRole('heading', { name: 'Dasbor', level: 1 })).toBeVisible();

    const nav = page.getByRole('navigation', { name: 'Navigasi supervisor' });
    if (isMobile(info.project.name)) {
      await expect(nav.getByRole('link', { name: 'Dasbor' })).toBeVisible();
      await nav.getByRole('button', { name: 'Lainnya' }).click();
      const sheet = page.getByRole('dialog');
      await expect(sheet.getByText('Pengaturan')).toBeVisible();
      await expect(sheet.getByText('Log audit')).toBeVisible();
    } else {
      await expect(nav.getByRole('link', { name: 'Dasbor' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(nav.getByText('Data master')).toBeVisible();
    }
  });

  test('screens that are not built yet are disabled, not dead links', async ({ page }, info) => {
    test.skip(isMobile(info.project.name), 'sidebar is desktop only');
    await page.goto('/spv');
    const nav = page.getByRole('navigation', { name: 'Navigasi supervisor' });
    await expect(nav.getByRole('link', { name: 'Analitik' })).toHaveCount(0);
    await expect(nav.getByText('Analitik')).toBeVisible();
  });
});

test.describe('theme', () => {
  test('the toggle cycles and the choice survives a reload', async ({ page }) => {
    await page.goto('/ba');
    const html = page.locator('html');
    await expect(html).not.toHaveAttribute('data-theme', /.+/);

    const toggle = page.getByRole('button', { name: /^Tema tampilan:/ });
    await toggle.click(); // system -> light
    await expect(html).toHaveAttribute('data-theme', 'light');
    await toggle.click(); // light -> dark
    await expect(html).toHaveAttribute('data-theme', 'dark');

    // The server action persists the cookie asynchronously.
    await expect
      .poll(async () => (await page.context().cookies()).find((c) => c.name === 'theme')?.value)
      .toBe('dark');
    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'dark');
  });
});

test.describe('accessibility (axe)', () => {
  for (const scheme of ['light', 'dark'] as const) {
    for (const path of ['/', '/ba', '/spv']) {
      test(`${path} has no violations in ${scheme} mode`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(path);
        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze();
        expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
      });
    }
  }
});

test.describe('security headers and plumbing', () => {
  test('sends a nonce CSP and a request id, and scripts carry the nonce', async ({ page }) => {
    const response = await page.goto('/ba');
    const csp = response?.headers()['content-security-policy'] ?? '';
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
    expect(nonce, 'nonce present in CSP').toBeTruthy();
    expect(csp).toContain("frame-ancestors 'none'");
    expect(response?.headers()['x-request-id']).toBeTruthy();
    expect(response?.headers()['x-content-type-options']).toBe('nosniff');
    expect(response?.headers()['permissions-policy']).toContain('geolocation=()');

    const scriptNonces = await page
      .locator('script[nonce]')
      .evaluateAll((nodes) => nodes.map((node) => (node as HTMLScriptElement).nonce));
    expect(scriptNonces.length).toBeGreaterThan(0);
    expect(new Set(scriptNonces)).toEqual(new Set([nonce]));
  });

  test('each request gets a different nonce', async ({ request }) => {
    const read = async () =>
      /'nonce-([^']+)'/.exec(
        (await request.get('/ba')).headers()['content-security-policy'] ?? '',
      )?.[1];
    expect(await read()).not.toBe(await read());
  });

  test('health is ok and ready reports the database honestly', async ({ request }) => {
    const health = await request.get('/api/health');
    expect(health.status()).toBe(200);
    expect(await health.json()).toMatchObject({ status: 'ok' });

    // Ready means the database answers AND has exactly this build's migrations. Without a
    // migrated database it must say so (503), never pretend.
    const ready = await request.get('/api/ready');
    const body = await ready.json();
    expect([200, 503]).toContain(ready.status());
    if (ready.status() === 200) {
      expect(body).toMatchObject({
        status: 'ready',
        checks: { database: 'ok', migrations: 'current' },
      });
    } else {
      expect(body.status).toBe('not_ready');
      expect(body.checks.database === 'ok' ? body.checks.migrations : 'unknown').not.toBe(
        'current',
      );
    }
  });

  test('manifest is valid and every icon resolves to a PNG', async ({ request }) => {
    const res = await request.get('/manifest.webmanifest');
    expect(res.status()).toBe(200);
    const manifest = await res.json();
    expect(manifest).toMatchObject({ display: 'standalone', lang: 'id', start_url: '/' });
    expect(manifest.icons.some((i: { purpose: string }) => i.purpose === 'maskable')).toBe(true);
    for (const icon of manifest.icons as Array<{ src: string }>) {
      const png = await request.get(icon.src);
      expect(png.status(), icon.src).toBe(200);
      expect(png.headers()['content-type']).toContain('image/png');
    }
  });
});
