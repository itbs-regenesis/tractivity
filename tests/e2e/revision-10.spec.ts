import type { Page } from '@playwright/test';
import { startAs } from './auth-helpers';
import { expect, test } from './fixtures';

// Revision 10: the event calendar (D173) and the DA analysis (D174).

/**
 * Opens the popup of one event of today. A mouse clicks its name; a finger taps the day first,
 * and so does a mouse when the name is behind "+n lagi" (other tests add events too).
 */
async function openEvent(page: Page, name: string) {
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  const chip = page.getByRole('button', { name, exact: true });
  const touch = await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches);
  if (!touch && (await chip.count()) > 0) return chip.click();
  if (touch)
    await page
      .locator('button[data-day][aria-label*="event"]:not([aria-label$=" 0 event"])')
      .first()
      .click();
  else
    await page
      .getByRole('button', { name: /^\+\d+ lagi$/ })
      .first()
      .click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: new RegExp(name) })
    .click();
}

test.describe('event calendar', () => {
  test('the SPV clicks a date and records a discount event for every product', async ({
    page,
  }, info) => {
    await startAs(page, info, 'spv');
    await page.goto('/dasbor/kalender');
    await expect(page.getByRole('heading', { level: 1, name: 'Kalender event' })).toBeVisible();
    const name = `Beautyfest ${info.project.name} ${Date.now()}`;

    await page.getByRole('button', { name: 'Tambah event' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Nama event').fill(name);
    const stores = dialog.getByRole('list').first();
    await stores.getByRole('checkbox').nth(0).check();
    await stores.getByRole('checkbox').nth(1).check();
    await dialog.getByRole('button', { name: 'Simpan event' }).click();
    await expect(dialog.getByRole('alert')).toHaveText('Pilih minimal satu jenis promosi.');
    await dialog.getByRole('checkbox', { name: 'Diskon' }).check();
    await dialog.getByLabel('Isi massal (%)').fill('15');
    await dialog.getByRole('button', { name: 'Terapkan ke semua' }).click();
    await dialog.getByRole('button', { name: 'Simpan event' }).click();
    await expect(page.getByText('Event tersimpan.').first()).toBeVisible();

    await openEvent(page, name);
    await expect(page.getByRole('dialog').getByRole('heading', { name })).toBeVisible();
    await expect(page.getByRole('dialog').getByText(/Diskon \d+ produk/)).toBeVisible();
    await expect(page.getByRole('dialog').getByText('Toko (2)')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('a DA taps a date, adds an event, opens it and removes it', async ({ page }, info) => {
    await startAs(page, info, 'baView');
    await page.goto('/ba');
    await page.getByRole('link', { name: 'Buka kalender event' }).click();
    await expect(page).toHaveURL(/\/ba\/kalender$/);
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    const name = `Workshop ${info.project.name} ${Date.now()}`;

    await page.getByRole('button', { name: 'Tambah event' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Nama event').fill(name);
    const first = dialog.getByRole('list').first().getByRole('checkbox').first();
    // one work store is ticked already; with more, the DA ticks one
    if (await first.isVisible()) await first.check();
    await dialog.getByRole('checkbox', { name: 'Workshop' }).check();
    await dialog.getByRole('button', { name: 'Simpan event' }).click();
    await expect(page.getByText('Event tersimpan.').first()).toBeVisible();

    await openEvent(page, name);
    await page.getByRole('button', { name: `Hapus: ${name}` }).click();
    await page.getByRole('button', { name: 'Hapus event' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  });
});

test.describe('DA analysis', () => {
  test('the DA sees their history with period filters and can download it', async ({
    page,
  }, info) => {
    await startAs(page, info, 'baView');
    await page.goto('/ba/performa');
    await expect(
      page.getByRole('heading', { name: 'Riwayat dan analisis penjualan' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Bulan lalu' }).click();
    await expect(page.getByText('Nominal', { exact: true }).first()).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Unduh Excel' }).click();
    expect((await download).suggestedFilename()).toMatch(/^tractivity-performa-saya_.*\.xlsx$/);
  });

  test('the Manager opens the full analysis of one DA on Capaian', async ({ page }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/capaian');
    // the disclosure button of the first DA, whichever of its two names it has
    const toggle = page.getByRole('button', { name: /^(Lihat|Tutup) rincian / }).first();
    await toggle.click();
    await expect(page.getByRole('heading', { name: /^Analisis lengkap / })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Unduh Excel' })).toBeVisible();
    await expect(page.getByText('Unit terjual', { exact: true }).first()).toBeVisible();

    // the button at the end closes it and gives focus back to the button that opened it
    await page
      .getByRole('button', { name: /^Tutup rincian / })
      .last()
      .click();
    await expect(page.getByRole('heading', { name: /^Analisis lengkap / })).toHaveCount(0);
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');

    // and so does Escape, from the keyboard
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toBeFocused();
  });
});

/** Answers the analysis with a quarter of made up sales, so the drawings can be checked. */
async function fakeSales(page: Page) {
  await page.route(/\/api\/v1\/(analytics\/da\/|performance\/analytics\?)/, async (route) => {
    const url = new URL(route.request().url());
    const from = url.searchParams.get('from') as string;
    const to = url.searchParams.get('to') as string;
    const daily: Array<{ date: string; valueIdr: number; units: number; transactions: number }> =
      [];
    for (let at = Date.parse(from), i = 0; at <= Date.parse(to); at += 86_400_000, i++) {
      if (i % 3 !== 0) continue;
      const units = 2 + (i % 7);
      daily.push({
        date: new Date(at).toISOString().slice(0, 10),
        units,
        valueIdr: units * 210_000,
        transactions: 2,
      });
    }
    const units = daily.reduce((sum, d) => sum + d.units, 0);
    const names = [
      'Uriage Eau Thermale Water Cream 40 ml',
      'Uriage Bariesun SPF50+ Fluid 50 ml',
      'Uriage Hyseac Cleansing Gel 150 ml',
      'Uriage Bariederm Cica Cream 40 ml',
      'Uriage Xemose Lipid Cream 200 ml',
      'Uriage Roseliane Anti Redness Cream 40 ml',
    ];
    const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    await route.fulfill({
      json: {
        baId: id(99),
        baName: 'Contoh',
        from,
        to,
        totals: {
          valueIdr: units * 210_000,
          units,
          transactions: daily.length * 2,
          activeDays: daily.length,
          valuePerTransaction: 420_000,
        },
        daily,
        products: names.map((name, i) => ({
          productId: id(i),
          name,
          units: 40 - i * 6,
          valueIdr: (40 - i * 6) * 210_000,
        })),
        stores: ['GUARD GRAND INDONESIA', 'GUARD KOTA KASABLANKA', 'GUARD PONDOK INDAH MALL'].map(
          (name, i) => ({
            outletId: id(50 + i),
            name,
            activeDays: 12 - i * 3,
            units: 60 - i * 15,
            transactions: 20 - i * 4,
            valueIdr: (60 - i * 15) * 210_000,
          }),
        ),
        log: [],
        unpricedUnits: 0,
        events: [],
      },
    });
  });
}

test.describe('DA analysis drawings', () => {
  for (const [who, path] of [
    ['manager', '/dasbor/capaian'],
    ['baView', '/ba/performa'],
  ] as const) {
    test(`weekly columns, best products and stores on ${path}`, async ({ page }, info) => {
      await fakeSales(page);
      await startAs(page, info, who);
      await page.goto(path);
      if (who === 'manager') {
        await page
          .getByRole('button', { name: /^Lihat rincian / })
          .first()
          .click();
      }
      await page.getByRole('button', { name: '3 bulan terakhir' }).click();
      const weekly = page.getByRole('region', { name: 'Penjualan per minggu' });
      // a quarter is more than ten weeks
      await expect.poll(() => weekly.getByRole('listitem').count()).toBeGreaterThan(9);
      await expect(page.getByRole('heading', { name: 'Produk terlaris' })).toBeVisible();
      await expect(
        page.getByRole('heading', { name: 'Toko dengan penjualan terbanyak' }),
      ).toBeVisible();
      await weekly.scrollIntoViewIfNeeded();
      // the newest week is the one in sight, also when the quarter does not fit
      await expect(weekly.getByRole('listitem').last()).toBeInViewport();
    });
  }
});
