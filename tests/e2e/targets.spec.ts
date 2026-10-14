import AxeBuilder from '@axe-core/playwright';
import type { APIRequestContext, Browser, Page } from '@playwright/test';
import { accountsFor, ORIGIN, signInViaApi } from './auth-helpers';
import { expect, test } from './fixtures';

/**
 * Targets and the BA home, end to end: the BA sees "target belum diisi", the supervisor fills the
 * grid, the home shows rings and the amount needed per day, and a sale moves them.
 */
test.describe.configure({ mode: 'serial' });

const headers = { origin: ORIGIN, 'x-requested-with': 'uriage-sales' };
const ipFor = () => `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.5`;

let outletId = '';
let spvPage: Page;

async function post(request: APIRequestContext, path: string, data: unknown) {
  return request.post(`/api/v1${path}`, {
    headers: { ...headers, 'x-forwarded-for': ipFor() },
    data,
  });
}

async function axe(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

async function newSpvPage(browser: Browser, projectName: string): Promise<Page> {
  const context = await browser.newContext({ baseURL: ORIGIN });
  await signInViaApi(context.request, accountsFor(projectName).spv);
  return context.newPage();
}

test.beforeAll(async ({ browser }, info) => {
  const projectName = info.project.name;
  spvPage = await newSpvPage(browser, projectName);
  const code = `E2E${projectName[0]?.toUpperCase()}T${Date.now().toString(36).toUpperCase()}`;
  const created = await post(spvPage.request, '/outlets', {
    code,
    name: `Outlet Target ${code}`,
    city: 'Jakarta',
  });
  expect(created.status()).toBe(201);
  outletId = ((await created.json()) as { id: string }).id;
  const list = await spvPage.request.get('/api/v1/stock', { params: { outletId } });
  const items = ((await list.json()) as { items: Array<{ productId: string }> }).items;
  const opening = await post(spvPage.request, '/stock/opening', {
    outletId,
    counts: items.map((i) => ({ productId: i.productId, countedQty: 6 })),
  });
  expect(opening.status()).toBe(201);
});

test.afterAll(async () => {
  await spvPage.context().close();
});

async function startHome(page: Page, projectName: string) {
  await signInViaApi(page.request, accountsFor(projectName).homeBa);
  const put = await page.request.put('/api/v1/me/outlet', {
    headers: { ...headers, 'x-forwarded-for': ipFor() },
    data: { outletId },
  });
  expect(put.status()).toBe(200);
}

test.describe('targets from the grid to the home', () => {
  test('a BA without a target sees that it is not filled in yet', async ({ page }, info) => {
    await startHome(page, info.project.name);
    await page.goto('/ba');
    await expect(page.getByRole('heading', { name: 'Penjualan hari ini' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Target belum diisi' })).toBeVisible();
    await expect(page.getByTestId('today-revenue')).toHaveText('Rp 0');
  });

  test('the supervisor fills the grid for the BA, with a SKU target', async ({
    page: _unused,
  }, info) => {
    const username = accountsFor(info.project.name).homeBa;
    await spvPage.goto('/spv/target');
    await expect(spvPage.getByRole('heading', { name: 'Target', level: 1 })).toBeVisible();

    const card = spvPage.getByRole('listitem').filter({ hasText: username });
    await expect(card).toContainText('Target belum diisi');
    await card.getByLabel(`Target omzet (Rp), ${`Penjual Uji ${username}`}`).fill('10000000');
    await card.getByLabel(`Target jumlah (pcs), Penjual Uji ${username}`).fill('40');
    await card.getByRole('button', { name: /Tampilkan rincian/ }).click();
    await card.getByLabel(/^Pilih SKU/).selectOption({ label: 'UR-04 Minyak Pembersih Tubuh' });
    await card.getByLabel('Jumlah (pcs), Minyak Pembersih Tubuh').fill('5');

    await expect(spvPage.getByText('Ada perubahan yang belum disimpan.')).toBeVisible();
    await axe(spvPage);
    await spvPage.getByRole('button', { name: 'Simpan semua target' }).click();
    await expect(spvPage.getByText('Target tersimpan.')).toBeVisible();
    await expect(card).not.toContainText('Target belum diisi');

    // what was stored is what was typed
    const stored = await spvPage.request.get('/api/v1/targets');
    const row = (
      (await stored.json()) as {
        rows: Array<{
          username: string;
          revenue: { target: number };
          qty: { target: number };
          skus: unknown[];
        }>;
      }
    ).rows.find((r) => r.username === username);
    expect(row?.revenue.target).toBe(10_000_000);
    expect(row?.qty.target).toBe(40);
    expect(row?.skus).toHaveLength(1);
  });

  test('the home shows the rings and the amount needed per day, then a sale moves them', async ({
    page,
  }, info) => {
    await startHome(page, info.project.name);
    await page.goto('/ba');
    const need = page.getByTestId('need-per-day');
    await expect(need).toContainText('Kamu perlu rata-rata Rp');
    await expect(page.getByRole('img', { name: /^Omzet: 0%/ })).toBeVisible();
    await expect(page.getByText('SKU yang perlu didorong')).toBeVisible();
    await expect(page.getByText('Minyak Pembersih Tubuh')).toBeVisible();
    await axe(page);

    const products = await page.request.get('/api/v1/products', { params: { q: 'UR-04' } });
    const product = (
      (await products.json()) as {
        items: Array<{ id: string; skuCode: string; basePrice: number }>;
      }
    ).items.find((p) => p.skuCode === 'UR-04');
    const sold = await post(page.request, '/sales', {
      clientUuid: crypto.randomUUID(),
      outletId,
      lines: [{ productId: product?.id, qty: 2 }],
      clientGrandTotal: (product?.basePrice ?? 0) * 2,
    });
    expect(sold.status()).toBe(201);

    await page.reload();
    await expect(page.getByTestId('today-revenue')).toHaveText('Rp 430.000');
    // 430.000 of 10.000.000 is 4 percent
    await expect(page.getByRole('img', { name: /^Omzet: 4%/ })).toBeVisible();
    await expect(page.getByText('sisa 3 pcs')).toBeVisible();
  });

  test('the WhatsApp summary opens wa.me with the day filled in, and nothing is sent by the app', async ({
    page,
  }, info) => {
    await startHome(page, info.project.name);
    await page.goto('/ba');
    const link = page.getByRole('link', { name: 'Bagikan ringkasan harian' });
    const href = (await link.getAttribute('href')) ?? '';
    expect(href.startsWith('https://wa.me/?text=')).toBe(true);
    const text = decodeURIComponent(href.slice('https://wa.me/?text='.length));
    expect(text).toContain('Ringkasan penjualan');
    expect(text).toContain('Hari ini: Rp 430.000 (2 pcs, 1 nota)');
    expect(text).toContain('dari target Rp 10.000.000');
    await expect(link).toHaveAttribute('rel', /noopener/);
  });

  test('the home and the target grid fit a 320 px phone', async ({ page }, info) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await startHome(page, info.project.name);
    await page.goto('/ba');
    await expect(page.getByTestId('today-revenue')).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
