import { randomUUID } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { startAs } from './auth-helpers';
import { ORIGIN } from './env';
import { expect, test } from './fixtures';

const write = { origin: ORIGIN, 'x-requested-with': 'tractivity' };

test.describe('security headers', () => {
  test('pages and the API carry the headers the policy needs, and nothing signed in is cached', async ({
    page,
  }, info) => {
    await startAs(page, info, 'manager');

    for (const path of ['/login', '/dasbor', '/api/v1/auth/me']) {
      const response = await page.request.get(path);
      const h = response.headers();
      const where = `${path} (${response.status()})`;
      expect(h['x-content-type-options'], where).toBe('nosniff');
      expect(h['x-frame-options'], where).toBe('DENY');
      expect(h['cross-origin-resource-policy'], where).toBe('same-origin');
      expect(h['cross-origin-opener-policy'], where).toBe('same-origin');
      expect(h['referrer-policy'], where).toBe('strict-origin-when-cross-origin');
      expect(h['permissions-policy'], where).toContain('camera=()');
      expect(h['strict-transport-security'], where).toContain('max-age=');
      expect(h['x-powered-by'], where).toBeUndefined();
      if (!path.startsWith('/api/')) {
        const csp = h['content-security-policy'] ?? '';
        expect(csp, where).toContain("frame-ancestors 'none'");
        expect(csp, where).toContain("object-src 'none'");
        expect(csp, where).toMatch(/script-src [^;]*'nonce-/);
        expect(csp, where).not.toContain('unsafe-eval');
        expect(csp, where).not.toMatch(/script-src[^;]*'unsafe-inline'/);
      }
    }

    // what needs a session must not be stored by the browser or a shared cache
    for (const path of ['/dasbor', '/dasbor/pengguna', '/api/v1/auth/me', '/api/v1/users']) {
      const response = await page.request.get(path);
      expect(response.headers()['cache-control'], path).toMatch(/no-store/);
    }
  });

  test('the nonce changes with every request', async ({ page }) => {
    const nonce = async () => {
      const response = await page.request.get('/login');
      return /'nonce-([^']+)'/.exec(response.headers()['content-security-policy'] ?? '')?.[1];
    };
    const [first, second] = [await nonce(), await nonce()];
    expect(first).toBeTruthy();
    expect(first).not.toBe(second);
  });
});

test.describe('text typed by people never runs as script', () => {
  const PAYLOADS = [
    '<img src=x onerror="window.__xss=1">',
    '<script>window.__xss=1</script>',
    '"><svg onload="window.__xss=1">',
    'javascript:window.__xss=1//',
  ];

  test('in region, outlet and account names, on the dashboards and in the audit log', async ({
    page,
  }, info) => {
    await startAs(page, info, 'manager');
    const tag = randomUUID().slice(0, 6);

    const regionName = `${PAYLOADS[0]} ${tag}`;
    const region = await page.request.post('/api/v1/regions', {
      headers: write,
      data: { name: regionName },
    });
    expect(region.status()).toBe(201);
    const regionId = ((await region.json()) as { id: string }).id;

    const outletName = `${PAYLOADS[1]} ${tag}`;
    const outlet = await page.request.post('/api/v1/outlets', {
      headers: write,
      data: { regionId, name: outletName, city: PAYLOADS[3] },
    });
    expect(outlet.status()).toBe(201);

    const person = await page.request.post('/api/v1/users', {
      headers: write,
      data: {
        username: `xss${tag}`,
        fullName: `${PAYLOADS[2]} ${tag}`,
        role: 'BA',
        regionId,
      },
    });
    expect(person.status()).toBe(201);

    page.on('dialog', (dialog) => {
      void dialog.dismiss();
      throw new Error(`a script opened a dialog: ${dialog.message()}`);
    });

    for (const path of ['/dasbor/master', '/dasbor/pengguna', '/dasbor/audit']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      expect(
        await page.evaluate(() => (window as unknown as { __xss?: number }).__xss),
        path,
      ).toBeUndefined();
      // none of it became an element
      expect(
        await page.locator('img[src="x"], svg[onload], script:not([src])[data-x]').count(),
      ).toBe(0);
    }

    // shown as plain text where the name is listed
    await page.goto('/dasbor/pengguna');
    await page.getByPlaceholder('Cari nama atau pengguna').fill(`xss${tag}`);
    await expect(page.getByText(`${PAYLOADS[2]} ${tag}`, { exact: false })).toBeVisible();

    await page.goto('/dasbor/audit');
    await expect(page.locator('body')).toContainText('region.created');
  });
});

test.describe('the API refuses what a browser form would not send', () => {
  test('a write without the custom header or from another origin is refused', async ({
    page,
  }, info) => {
    await startAs(page, info, 'manager');
    const plain = await page.request.post('/api/v1/regions', {
      headers: { origin: ORIGIN },
      data: { name: 'Tanpa header khusus' },
    });
    expect(plain.status()).toBe(403);
    const foreign = await page.request.post('/api/v1/regions', {
      headers: { origin: 'https://evil.example', 'x-requested-with': 'tractivity' },
      data: { name: 'Dari situs lain' },
    });
    expect(foreign.status()).toBe(403);
  });
});

test.describe('methods nobody uses', () => {
  test('TRACE never echoes the request back', async () => {
    const answer = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = httpRequest(
        `${ORIGIN}/login`,
        { method: 'TRACE', headers: { 'x-secret-marker': 'must-not-come-back' } },
        (res) => {
          let body = '';
          res.on('data', (chunk) => {
            body += chunk;
          });
          res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
        },
      );
      req.on('error', reject);
      req.end();
    });
    expect(answer.status).not.toBe(200);
    expect(answer.body).not.toContain('must-not-come-back');
    expect(answer.body).not.toMatch(/stack|TypeError|node_modules/i);
  });
});
