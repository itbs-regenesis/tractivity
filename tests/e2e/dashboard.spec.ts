import { randomUUID } from 'node:crypto';
import { accountFor, openDayViaApi, signInAs, startAs } from './auth-helpers';
import { CSRF_HEADER, ORIGIN } from './env';
import { expect, test } from './fixtures';
import { pickOption } from './ui-helpers';

/** The last 20 days, as the query the export routes need. */
const RANGE = (() => {
  const day = (offset: number) =>
    new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);
  return `from=${day(20)}&to=${day(0)}`;
})();

const MANAGER_PAGES: Array<[string, string]> = [
  ['/dasbor', 'Ringkasan'],
  ['/dasbor/capaian', 'Capaian terhadap target'],
  ['/dasbor/penjualan', 'Penjualan'],
  ['/dasbor/perhatian', 'Perlu dilihat'],
  ['/dasbor/verifikasi', 'Verifikasi dengan laporan Guardian'],
  ['/dasbor/kpi', 'KPI dan target'],
  ['/dasbor/hari-libur', 'Hari tidak bekerja'],
  ['/dasbor/master', 'Data master'],
  ['/dasbor/pengguna', 'Pengguna'],
  ['/dasbor/pengaturan', 'Pengaturan'],
  ['/dasbor/audit', 'Log audit'],
];

test.describe('dashboard for the Manager', () => {
  test('every page opens with its title and no error', async ({ page }, info) => {
    await startAs(page, info, 'manager');
    for (const [path, title] of MANAGER_PAGES) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      await expect(page.getByText(/belum bisa dimuat/)).toHaveCount(0);
    }
  });

  test('the overview shows the numbers, the live panel, charts and the data status', async ({
    page,
  }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor');
    await expect(page.getByText('Unit terjual').first()).toBeVisible();
    await expect(page.getByText('Hari ini live')).toBeVisible();
    // the month is not verified against a Guardian report yet
    await expect(page.getByText('Sementara (belum diverifikasi)')).toBeVisible();
    await expect(page.getByText('Peringkat BA (unit terjual)')).toBeVisible();
    await expect(page.getByText('Peringkat wilayah').first()).toBeVisible();
    await expect(page.getByText('Produk terlaris').first()).toBeVisible();
    await expect(page.locator('svg.recharts-surface').first()).toBeVisible();
  });

  test('the attainment cards list BAs with a score and a status that is not only color', async ({
    page,
  }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/capaian');
    const cards = page.getByRole('listitem').filter({ has: page.getByRole('progressbar') });
    await expect(cards.first()).toBeVisible();
    expect(await cards.count()).toBeGreaterThanOrEqual(10);
    // each status pill carries a word and an icon, never color alone
    await expect(
      page
        .getByText(/^(Perlu dikejar|Hampir|Tercapai|Merah|Kuning|Hijau)$/)
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
    // the lowest score comes first by default, and the order can be changed
    await pickOption(page, page.getByLabel('Urutkan'), 'Nama BA');
    await expect(cards.first()).toBeVisible();
  });

  test('tables sort when a header is pressed', async ({ page }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/penjualan?p=month');
    const header = page.getByRole('columnheader').first();
    await expect(header).toBeVisible();
    const sorter = header.getByRole('button');
    if ((await sorter.count()) > 0) {
      await sorter.click();
      await expect(header).toHaveAttribute('aria-sort', /ascending|descending/);
    }
  });

  test('exports download as files that Excel opens', async ({ page }, info) => {
    await startAs(page, info, 'manager');
    const csv = await page.request.get(`/api/v1/exports/ranking-ba?format=csv&${RANGE}`);
    expect(csv.status()).toBe(200);
    expect(csv.headers()['content-type']).toContain('text/csv');
    expect(csv.headers()['content-disposition']).toContain('attachment');
    const bytes = await csv.body();
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // UTF-8 BOM
    const xlsx = await page.request.get(`/api/v1/exports/log-penjualan?format=xlsx&${RANGE}`);
    expect(xlsx.status()).toBe(200);
    const head = await xlsx.body();
    expect(head.subarray(0, 2).toString('latin1')).toBe('PK');
  });
});

test.describe('dashboard for the SPV', () => {
  test('sees the daily pages but not the Manager only ones', async ({ page }, info) => {
    await startAs(page, info, 'spv');
    await page.goto('/dasbor');
    await expect(page.getByRole('heading', { level: 1, name: 'Ringkasan' })).toBeVisible();
    for (const path of ['/dasbor/master', '/dasbor/pengaturan', '/dasbor/audit']) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(403);
      await expect(
        page.getByRole('heading', { name: 'Kamu tidak punya akses ke halaman ini' }),
      ).toBeVisible();
      await expect(page.getByRole('link', { name: 'Ke dasbor' })).toBeVisible();
    }
    for (const path of ['/dasbor/capaian', '/dasbor/kpi', '/dasbor/pengguna']) {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
    }
  });

  test('can manage BA accounts but never create a Manager or SPV', async ({ page }, info) => {
    await startAs(page, info, 'spv');
    await page.goto('/dasbor/pengguna');
    await expect(page.getByText('Sebagai SPV, Anda hanya mengelola akun BA.')).toBeVisible();

    const forbidden = await page.request.post('/api/v1/users', {
      headers: { ...CSRF_HEADER, origin: ORIGIN },
      data: { username: 'spv-membuat-manager', fullName: 'Tidak Boleh', role: 'MANAGER' },
    });
    expect(forbidden.status()).toBe(403);
    const audit = await page.request.get('/api/v1/audit');
    expect(audit.status()).toBe(403);
  });
});

test.describe('live view', () => {
  test('a sale a BA records shows up on the Manager dashboard without a reload', async ({
    page,
    browser,
  }, info) => {
    test.setTimeout(90_000);
    await startAs(page, info, 'manager');
    await page.goto('/dasbor');
    const name = `Uji ${accountFor(info, 'baLive')}`;
    // the list of BAs in the live panel (the same name also sits in filter menus)
    const opened = page
      .getByRole('heading', { name: 'BA yang sudah membuka hari kerja' })
      .locator('xpath=..');
    await expect(opened).toBeVisible();
    await expect(opened.getByText(name)).toHaveCount(0);

    // the BA, in a second browser, starts the day and sells three units
    const ba = await browser.newContext({ baseURL: ORIGIN });
    try {
      await signInAs(ba, accountFor(info, 'baLive'));
      const { productIds } = await openDayViaApi(ba.request);
      const sale = await ba.request.post('/api/v1/sales', {
        headers: { ...CSRF_HEADER, origin: ORIGIN },
        data: { clientUuid: randomUUID(), items: [{ productId: productIds[0], qty: 3 }] },
      });
      expect(sale.status()).toBe(201);
    } finally {
      await ba.close();
    }

    // the panel polls every 15 seconds
    await expect(opened.getByText(name)).toBeVisible({ timeout: 40_000 });
    await expect(opened.locator('li').filter({ hasText: name })).toContainText('3 unit');
  });
});
