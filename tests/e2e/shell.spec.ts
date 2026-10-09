import AxeBuilder from '@axe-core/playwright';
import { startAs } from './auth-helpers';
import { expect, test } from './fixtures';

const isMobile = (name: string) => name === 'mobile';

test.describe('protected pages send visitors to sign in', () => {
  for (const path of [
    '/',
    '/ba',
    '/ba/akun',
    '/ba/outlet',
    '/spv',
    '/spv/master',
    '/spv/akun',
    '/ganti-sandi',
  ]) {
    test(`${path} redirects to /login`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole('heading', { name: 'Masuk', level: 1 })).toBeVisible();
    });
  }
});

test.describe('BA shell', () => {
  test.beforeEach(async ({ page }, info) => {
    await startAs(page, info, 'ba');
  });

  test('greets the BA, shows the outlet, and marks Beranda as the current page', async ({
    page,
  }) => {
    await page.goto('/ba');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Halo,');
    await expect(page.getByText('Guardian Mal Pantai Indah').first()).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Navigasi utama' });
    await expect(nav.getByRole('link', { name: 'Beranda' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(nav.getByRole('link', { name: 'Akun' })).toBeVisible();
    // screens that arrive in later phases are shown disabled, not as dead links
    await expect(nav.getByRole('link', { name: 'Jual' })).toHaveCount(0);
    await expect(nav.getByText('Jual', { exact: true })).toBeVisible();
  });

  test('every bottom tab is at least 48px tall', async ({ page }) => {
    await page.goto('/ba');
    const links = page.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('link');
    for (const link of await links.all()) {
      expect((await link.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(48);
    }
  });

  test('the outlet chip shows where the BA is', async ({ page }) => {
    await page.goto('/ba');
    await expect(
      page.getByRole('button', { name: /Outlet: Guardian Mal Pantai Indah/ }),
    ).toBeVisible();
  });
});

test.describe('supervisor shell', () => {
  test.beforeEach(async ({ page }, info) => {
    await startAs(page, info, 'spv');
  });

  test('uses a sidebar on desktop and a bottom bar with a "Lainnya" sheet on phones', async ({
    page,
  }, info) => {
    await page.goto('/spv');
    await expect(page.getByRole('heading', { name: 'Dasbor', level: 1 })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Navigasi supervisor' });
    if (isMobile(info.project.name)) {
      await nav.getByRole('button', { name: 'Lainnya' }).click();
      const sheet = page.getByRole('dialog');
      await expect(sheet.getByRole('link', { name: 'Data master' })).toBeVisible();
      await expect(sheet.getByText('Pengaturan')).toBeVisible();
    } else {
      await expect(nav.getByRole('link', { name: 'Dasbor' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(nav.getByRole('link', { name: 'Data master' })).toBeVisible();
      await expect(nav.getByRole('link', { name: 'Analitik' })).toHaveCount(0); // not built yet: disabled
      await expect(nav.getByText('Analitik')).toBeVisible();
    }
  });
});

test.describe('theme', () => {
  test('the toggle cycles and the choice survives a reload', async ({ page }, info) => {
    await startAs(page, info, 'ba');
    await page.goto('/ba');
    const html = page.locator('html');
    await expect(html).not.toHaveAttribute('data-theme', /.+/);

    const toggle = page.getByRole('button', { name: /^Tema tampilan:/ });
    await toggle.click(); // system -> light
    await expect(html).toHaveAttribute('data-theme', 'light');
    await toggle.click(); // light -> dark
    await expect(html).toHaveAttribute('data-theme', 'dark');

    await expect
      .poll(async () => (await page.context().cookies()).find((c) => c.name === 'theme')?.value)
      .toBe('dark');
    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'dark');
  });
});

// Edge case 15 (docs/EDGE_CASES.md): the smallest supported phone is 320 px wide.
test.describe('320 px screens', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  for (const [path, role] of [
    ['/login', null],
    ['/ba', 'ba'],
    ['/ba/akun', 'ba'],
    ['/spv', 'spv'],
    ['/spv/master', 'spv'],
  ] as const) {
    test(`${path} has no horizontal page scroll`, async ({ page }, info) => {
      if (role) await startAs(page, info, role);
      await page.goto(path);
      await expect(page.locator('main, form').first()).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test('the outlet chip and all five BA tabs fit', async ({ page }, info) => {
    await startAs(page, info, 'ba');
    await page.goto('/ba');
    const chip = page.getByRole('button', { name: /^Outlet:/ });
    expect(
      ((await chip.boundingBox())?.x ?? 0) + ((await chip.boundingBox())?.width ?? 0),
    ).toBeLessThanOrEqual(320);
    const nav = page.getByRole('navigation', { name: 'Navigasi utama' });
    for (const label of ['Beranda', 'Jual', 'Stok', 'Riwayat', 'Akun']) {
      const box = await nav.getByText(label, { exact: true }).boundingBox();
      expect((box?.x ?? -1) + (box?.width ?? 0)).toBeLessThanOrEqual(320);
    }
  });
});

test.describe('accessibility (axe, WCAG 2.1 AA)', () => {
  const screens: Array<[string, 'ba' | 'spv' | null]> = [
    ['/login', null],
    ['/ba', 'ba'],
    ['/ba/outlet', 'ba'],
    ['/ba/akun', 'ba'],
    ['/spv', 'spv'],
    ['/spv/master', 'spv'],
    ['/spv/akun', 'spv'],
  ];
  for (const scheme of ['light', 'dark'] as const) {
    for (const [path, role] of screens) {
      test(`${path} has no violations in ${scheme} mode`, async ({ page }, info) => {
        if (role) await startAs(page, info, role);
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(path);
        await expect(page.locator('main, form').first()).toBeVisible();
        await expect(page.getByRole('status', { name: 'Memuat' })).toHaveCount(0, {
          timeout: 10_000,
        });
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
    const response = await page.goto('/login');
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
        (await request.get('/login')).headers()['content-security-policy'] ?? '',
      )?.[1];
    expect(await read()).not.toBe(await read());
  });

  test('health is ok and ready reports the database and migrations honestly', async ({
    request,
  }) => {
    const health = await request.get('/api/health');
    expect(health.status()).toBe(200);
    expect(await health.json()).toMatchObject({ status: 'ok' });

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

  test('API responses are never cacheable and the session cookie is httpOnly', async ({
    request,
  }) => {
    const unauthenticated = await request.get('/api/v1/auth/me');
    expect(unauthenticated.status()).toBe(401);
    expect(unauthenticated.headers()['cache-control']).toBe('no-store');
    const login = await request.post('/api/v1/auth/login', {
      headers: { origin: 'http://127.0.0.1:3100', 'x-requested-with': 'uriage-sales' },
      data: { username: 'ba09', password: 'Uriage-Demo-2026' },
    });
    expect(login.status()).toBe(200);
    expect(login.headers()['set-cookie']).toMatch(/HttpOnly/i);
    expect(login.headers()['set-cookie']).toMatch(/SameSite=Lax/i);
  });
});
