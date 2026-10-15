import AxeBuilder from '@axe-core/playwright';
import type { APIRequestContext, Browser, Page } from '@playwright/test';
import { accountsFor, ORIGIN, signInViaApi } from './auth-helpers';
import { expect, test } from './fixtures';

/**
 * Requests and approvals, end to end, on an outlet this run creates and counts (see sales.spec).
 * A BA and a supervisor work in two browser contexts at the same time, like in real life.
 */
test.describe.configure({ mode: 'serial' });

const headers = { origin: ORIGIN, 'x-requested-with': 'uriage-sales' };
const ipFor = () => `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.7`;

let outletId = '';
let outletCode = '';
let spvPage: Page;

async function post(request: APIRequestContext, path: string, data: unknown) {
  return request.post(`/api/v1${path}`, {
    headers: { ...headers, 'x-forwarded-for': ipFor() },
    data,
  });
}

async function productId(
  request: APIRequestContext,
  sku: string,
): Promise<{ id: string; price: number }> {
  const res = await request.get('/api/v1/products', { params: { q: sku } });
  const found = (
    (await res.json()) as { items: Array<{ id: string; skuCode: string; basePrice: number }> }
  ).items.find((p) => p.skuCode === sku);
  if (!found) throw new Error(`product ${sku} not found`);
  return { id: found.id, price: found.basePrice };
}

async function newSpvPage(browser: Browser, projectName: string): Promise<Page> {
  const context = await browser.newContext({ baseURL: ORIGIN });
  await signInViaApi(context.request, accountsFor(projectName).spv);
  return context.newPage();
}

test.beforeAll(async ({ browser }, info) => {
  const projectName = info.project.name;
  spvPage = await newSpvPage(browser, projectName);
  const code = `E2E${projectName[0]?.toUpperCase()}R${Date.now().toString(36).toUpperCase()}`;
  outletCode = code;
  const created = await post(spvPage.request, '/outlets', {
    code,
    name: `Outlet Permintaan ${code}`,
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

async function startShop(page: Page, projectName: string) {
  await signInViaApi(page.request, accountsFor(projectName).requestBa);
  const put = await page.request.put('/api/v1/me/outlet', {
    headers: { ...headers, 'x-forwarded-for': ipFor() },
    data: { outletId },
  });
  expect(put.status()).toBe(200);
}

async function pickProduct(page: Page, search: string, name: RegExp) {
  await page.getByLabel('Pilih produk').fill(search);
  await page.getByRole('button', { name }).first().click();
}

async function axe(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

const stockOf = async (page: Page, sku: string) =>
  page.getByRole('main').getByRole('listitem').filter({ hasText: sku });

test.describe('restock from request to shelf', () => {
  test('the BA files a restock request and sees it waiting', async ({ page }, info) => {
    await startShop(page, info.project.name);
    await page.goto('/ba/permintaan');
    await page.getByRole('button', { name: 'Ajukan restok' }).click();
    const sheet = page.getByRole('dialog');
    await pickProduct(page, 'Gel Pembersih', /Gel Pembersih Lembut/);
    for (let i = 0; i < 3; i += 1) {
      await sheet.getByRole('button', { name: 'Tambah Gel Pembersih Lembut' }).click();
    }
    await sheet.getByLabel('Catatan (opsional)').fill('Stok tinggal sedikit');
    await sheet.getByRole('button', { name: 'Kirim permintaan' }).click();

    await expect(page.getByText('Permintaan terkirim ke supervisor.')).toBeVisible();
    // the list reloads after saving; earlier runs of this account leave decided requests behind
    await expect(
      page.getByRole('button', { name: /Restok/ }).filter({ hasText: 'Menunggu' }),
    ).toHaveCount(1);
  });

  test('the supervisor edits the quantity down and approves', async ({ page }, info) => {
    await spvPage.goto('/spv/persetujuan');
    await expect(
      spvPage.getByRole('heading', { name: 'Kotak persetujuan', level: 1 }),
    ).toBeVisible();
    await spvPage
      .getByRole('button', { name: new RegExp(`Restok · .*${outletCode}`) })
      .first()
      .click();
    const sheet = spvPage.getByRole('dialog');
    await expect(sheet).toContainText('Gel Pembersih Lembut');
    await sheet.getByRole('button', { name: 'Kurangi Gel Pembersih Lembut' }).click(); // 4 -> 3, wait: 1 + 3 clicks
    await axe(spvPage);
    await sheet.getByRole('button', { name: 'Setujui', exact: true }).click();
    await expect(spvPage.getByText('Permintaan disetujui.')).toBeVisible();
    void page;
    void info;
  });

  test('the BA is notified, confirms what arrived, and the stock goes up', async ({
    page,
  }, info) => {
    await startShop(page, info.project.name);
    await page.goto('/ba');
    await expect(
      page.getByRole('link', { name: /Buka notifikasi, \d+ belum dibaca/ }),
    ).toBeVisible();
    await page.goto('/ba/notifikasi');
    await expect(page.getByText('Restok disetujui').first()).toBeVisible();

    await page.goto('/ba/permintaan');
    await page
      .getByRole('button', { name: /Restok/ })
      .first()
      .click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByText('Disetujui', { exact: true }).first()).toBeVisible();
    // one fewer than approved arrived
    await sheet.getByRole('button', { name: 'Kurangi Gel Pembersih Lembut' }).click();
    await sheet.getByRole('button', { name: 'Simpan penerimaan' }).click();
    await expect(page.getByText('Penerimaan tercatat.')).toBeVisible();

    await page.goto('/ba/stok');
    // 6 counted + 2 received (3 approved, 1 short)
    await expect(await stockOf(page, 'UR-01')).toContainText('8');
  });
});

test.describe('adjustment and rejection', () => {
  test('a rejected adjustment shows the reason to the BA and changes no stock', async ({
    page,
  }, info) => {
    await startShop(page, info.project.name);
    await page.goto('/ba/permintaan');
    await page.getByRole('button', { name: 'Ajukan penyesuaian' }).click();
    const sheet = page.getByRole('dialog');
    await pickProduct(page, 'Busa Pembersih', /Busa Pembersih Wajah/);
    await sheet.getByRole('button', { name: 'Kurangi Busa Pembersih Wajah' }).click();
    await sheet.getByRole('button', { name: 'Kurangi Busa Pembersih Wajah' }).click();
    await sheet.getByLabel('Alasan Busa Pembersih Wajah').selectOption('rusak');
    await sheet.getByRole('button', { name: 'Kirim permintaan' }).click();
    await expect(page.getByText('Permintaan terkirim ke supervisor.')).toBeVisible();

    await spvPage.goto('/spv/persetujuan');
    await spvPage
      .getByRole('button', { name: new RegExp(`Penyesuaian stok · .*${outletCode}`) })
      .first()
      .click();
    const decision = spvPage.getByRole('dialog');
    await expect(decision).toContainText('Stok sistem');
    await expect(decision).toContainText('-2');
    await decision.getByRole('button', { name: 'Tolak', exact: true }).click();
    await spvPage.getByLabel('Alasan penolakan').fill('Hitung ulang dulu');
    await spvPage.getByRole('button', { name: 'Tolak permintaan' }).click();
    await expect(spvPage.getByText('Permintaan ditolak.')).toBeVisible();

    await page.goto('/ba/permintaan');
    await page
      .getByRole('button', { name: /Penyesuaian stok/ })
      .first()
      .click();
    await expect(page.getByRole('dialog')).toContainText('Hitung ulang dulu');
    await page.goto('/ba/stok');
    await expect(await stockOf(page, 'UR-02')).toContainText('6');
  });
});

test.describe('return of a sold item', () => {
  test('the BA asks for a return, the supervisor approves, and the unit is back on the shelf', async ({
    page,
  }, info) => {
    await startShop(page, info.project.name);
    const product = await productId(page.request, 'UR-03');
    const sold = await post(page.request, '/sales', {
      clientUuid: crypto.randomUUID(),
      outletId,
      lines: [{ productId: product.id, qty: 2 }],
      clientGrandTotal: product.price * 2,
    });
    expect(sold.status()).toBe(201);

    await page.goto('/ba/riwayat');
    await page
      .getByRole('button', { name: /^E2E\w+-\d{6}-0001/ })
      .first()
      .click();
    await page.getByRole('button', { name: 'Ajukan retur' }).click();
    const dialog = page.getByRole('dialog').last();
    await dialog.getByRole('button', { name: 'Tambah Air Micellar Kulit Sensitif' }).click();
    await dialog.getByRole('button', { name: 'Kirim permintaan' }).click();
    await expect(page.getByText('Permintaan terkirim ke supervisor.')).toBeVisible();

    await spvPage.goto('/spv/persetujuan');
    await spvPage
      .getByRole('button', { name: new RegExp(`Retur · .*${outletCode}`) })
      .first()
      .click();
    const decision = spvPage.getByRole('dialog');
    await expect(decision).toContainText('Air Micellar Kulit Sensitif');
    await decision.getByRole('button', { name: 'Setujui', exact: true }).click();
    await expect(spvPage.getByText('Permintaan disetujui.')).toBeVisible();

    await page.goto('/ba/stok');
    // 6 counted, 2 sold, 1 returned in resalable condition
    await expect(await stockOf(page, 'UR-03')).toContainText('5');
  });
});

test.describe('supervisor direct entry', () => {
  test('adds stock with a reason, at once', async ({ page }, info) => {
    void page;
    void info;
    await spvPage.goto('/spv/stok');
    await spvPage.getByRole('tab', { name: 'Per outlet' }).click();
    await spvPage.getByLabel('Pilih outlet').selectOption({ value: outletId });
    await spvPage.getByRole('button', { name: 'Tambah stok (restok)' }).click();
    const dialog = spvPage.getByRole('dialog');
    await dialog.getByLabel('Pilih produk').fill('Krim Pelembap Harian');
    await dialog
      .getByRole('button', { name: /Krim Pelembap Harian/ })
      .first()
      .click();
    await dialog.getByRole('button', { name: 'Tambah Krim Pelembap Harian' }).click();
    await dialog.getByLabel('Alasan').fill('Kiriman gudang pusat');
    await dialog.getByRole('button', { name: 'Simpan' }).click();
    await expect(spvPage.getByText('Stok tercatat.')).toBeVisible();
    await expect(
      spvPage.getByRole('main').getByRole('listitem').filter({ hasText: 'UR-05' }),
    ).toContainText('8');
    await axe(spvPage);
  });
});

test.describe('screens', () => {
  test('requests and inbox pass the accessibility check and fit 320 px', async ({ page }, info) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await startShop(page, info.project.name);
    for (const path of ['/ba/permintaan', '/ba/notifikasi']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await axe(page);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });
});
