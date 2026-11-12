import type { Page } from '@playwright/test';
import { ensureDayOpen, startAs } from './auth-helpers';
import { expect, test } from './fixtures';
import { pickOption } from './ui-helpers';

// Revision 5: the corrections of the owner's review (overlapping table cells, numbering from 1,
// native dark lists and marks, the sales figure first, tables that scroll on their own) and the
// supervisor's tools (deliveries and transfers, the visit plan, competitor tags).

/** A pattern that matches this text and only this text. */
const exactly = (text: string) =>
  new RegExp(`^${text.trim().replace(/[.*+?^$()|[\]\\{}]/g, '\\$&')}$`);

/** Every table cell: nothing inside may stick out of it to the right or the left. */
async function cellsThatOverflow(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    for (const td of document.querySelectorAll('td')) {
      const box = td.getBoundingClientRect();
      if (box.width === 0) continue;
      for (const child of td.children) {
        const c = child.getBoundingClientRect();
        if (c.width === 0) continue;
        if (c.right > box.right + 1.5 || c.left < box.left - 1.5) {
          found.push(
            `${(child.textContent ?? '').trim().slice(0, 40)} (${Math.round(c.right - box.right)}px)`,
          );
        }
      }
    }
    return found;
  });
}

test.describe('table cells never overlap', () => {
  for (const width of [600, 1280]) {
    test(`at ${width}px wide the traffic, work day and stock tables keep their text inside the cells`, async ({
      page,
    }, info) => {
      await startAs(page, info, 'manager');
      await page.setViewportSize({ width, height: 900 });
      for (const path of [
        '/dasbor/traffic?p=month',
        '/dasbor/stok-toko',
        '/dasbor/stok-realtime',
      ]) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
        expect(await cellsThatOverflow(page), `${path} at ${width}`).toEqual([]);
      }
      await page.goto('/dasbor/penjualan?p=month');
      await page.getByRole('tab', { name: 'Hari kerja' }).click();
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      expect(await cellsThatOverflow(page), `work days at ${width}`).toEqual([]);
    });
  }
});

test.describe('tables scroll inside their wrapper', () => {
  test('a long table has its own scrollbar and keeps its header in view', async ({
    page,
  }, info) => {
    await startAs(page, info, 'manager');
    await page.setViewportSize({ width: 1280, height: 600 });
    await page.goto('/dasbor/pengguna');
    const region = page.getByRole('region', { name: /Tabel/ }).first();
    await expect(region).toBeVisible();
    const style = await region.evaluate((el) => ({
      overflowY: getComputedStyle(el).overflowY,
      scrolls: el.scrollHeight > el.clientHeight,
    }));
    expect(style.overflowY).toBe('auto');
    if (style.scrolls) {
      await region.evaluate((el) => el.scrollTo({ top: 400 }));
      const head = await region.evaluate((el) => {
        const th = el.querySelector('th') as HTMLElement;
        return Math.abs(th.getBoundingClientRect().top - el.getBoundingClientRect().top);
      });
      expect(head).toBeLessThan(2);
    }
  });
});

test.describe('the scorecard question editor', () => {
  test('numbers start at 1 and the section is chosen from the app list, not a native one', async ({
    page,
  }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/scorecard/template');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Pertanyaan scorecard' }),
    ).toBeVisible();
    await expect(page.locator('tbody tr').first()).toBeVisible();
    const numbers = await page
      .locator('tbody tr td:first-child')
      .evaluateAll((cells) => cells.slice(0, 4).map((c) => (c.textContent ?? '').trim()));
    expect(numbers).toEqual(['1', '2', '3', '4']);

    await page.getByRole('button', { name: 'Tambah pertanyaan' }).click();
    await expect(page.locator('datalist')).toHaveCount(0);
    const dialog = page.getByRole('dialog');
    await pickOption(page, dialog.getByLabel(/^Bagian/), { index: 1 });
    await expect(dialog.getByLabel('Nomor urut')).toHaveValue(/^\d+$/);
  });
});

test.describe('radio and check marks', () => {
  test('the mark inside a chosen radio is white on the brand green, not black', async ({
    page,
  }, info) => {
    await startAs(page, info, 'baCount');
    await page.goto('/ba/mulai');
    const radio = page.getByRole('radio').first();
    await radio.check();
    // the fill eases in, so read it until it settles
    await expect
      .poll(() =>
        radio.evaluate((el) => ({
          dot: getComputedStyle(el, '::before').backgroundColor,
          fill: getComputedStyle(el).backgroundColor,
        })),
      )
      .toEqual({ dot: 'rgb(255, 255, 255)', fill: 'rgb(23, 165, 127)' });
  });
});

test.describe('BA Data Traffic', () => {
  test('the Uriage sales figure is the first card, then the counters and the competitor tags', async ({
    page,
  }, info) => {
    await startAs(page, info, 'baTags');
    await ensureDayOpen(page.request);
    await page.goto('/ba/traffic');
    const sales = page.getByText('Transaksi Uriage dari catatan penjualanmu');
    const visitors = page.getByText('Orang yang datang ke toko', { exact: true }).first();
    await expect(sales).toBeVisible();
    const [a, b] = [await sales.boundingBox(), await visitors.boundingBox()];
    expect(a && b && a.y < b.y).toBe(true);

    await page.getByRole('button', { name: 'Promo' }).first().click();
    await page.getByRole('button', { name: 'GWP' }).nth(1).click();
    await page.getByLabel('Orang yang datang ke toko', { exact: true }).fill('20');
    await page.getByRole('button', { name: 'Simpan data traffic' }).click();
    await expect(page.getByText('Data traffic tersimpan.')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Promo' }).first()).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});

test.describe('the supervisor tools', () => {
  test('a delivery is recorded and shows in the history', async ({ page }, info) => {
    await startAs(page, info, 'spv');
    await page.goto('/dasbor/stok-realtime');
    await page.getByRole('button', { name: 'Catat pengiriman atau pemindahan' }).click();
    const dialog = page.getByRole('dialog');
    await pickOption(page, dialog.getByLabel('Toko penerima'), { index: 1 });
    await pickOption(page, dialog.getByLabel('Produk'), { index: 1 });
    await dialog.getByLabel('Jumlah').fill('7');
    await dialog.getByRole('button', { name: 'Simpan catatan' }).click();
    await expect(page.getByText(/Tercatat\. Stok realtime/)).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Pengiriman dan pemindahan terbaru' }),
    ).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Pengiriman masuk' }).first()).toBeVisible();
  });

  test('a transfer to the same store is refused on the form', async ({ page }, info) => {
    await startAs(page, info, 'spv');
    await page.goto('/dasbor/stok-realtime');
    await page.getByRole('button', { name: 'Catat pengiriman atau pemindahan' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Pemindahan antar toko' }).click();
    const from = await pickOption(page, dialog.getByLabel('Dari toko'), { index: 1 });
    await pickOption(page, dialog.getByLabel('Ke toko'), exactly(from));
    await pickOption(page, dialog.getByLabel('Produk'), { index: 1 });
    await dialog.getByLabel('Jumlah').fill('1');
    await dialog.getByRole('button', { name: 'Simpan catatan' }).click();
    await expect(dialog.getByText('Toko asal dan tujuan tidak boleh sama.')).toBeVisible();
  });

  test('the visit plan lists stores with their alerts and goes to the forms', async ({
    page,
  }, info) => {
    await startAs(page, info, 'spv');
    await page.goto('/dasbor/kunjungan');
    await expect(page.getByRole('heading', { level: 1, name: 'Kunjungan toko' })).toBeVisible();
    await expect(page.getByText('Toko perlu perhatian')).toBeVisible();
    await expect(page.getByRole('table').first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Hitung stok' }).first()).toHaveAttribute(
      'href',
      '/dasbor/stok-toko/cek',
    );
  });

  test('the scorecard page shows the monthly trend', async ({ page }, info) => {
    await startAs(page, info, 'spv');
    await page.goto('/dasbor/scorecard');
    await expect(page.getByRole('heading', { name: 'Skor scorecard per bulan' })).toBeVisible();
  });

  test('the new datasets can be exported', async ({ page }, info) => {
    await startAs(page, info, 'manager');
    for (const kind of ['scorecard', 'pemindahan-stok', 'stok-realtime', 'klasifikasi']) {
      const res = await page.request.get(
        `/api/v1/exports/${kind}?from=2026-01-01&to=2026-12-31&format=csv`,
      );
      expect(res.status(), kind).toBe(200);
    }
  });
});
