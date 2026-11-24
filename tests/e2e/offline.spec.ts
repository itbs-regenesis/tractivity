import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { openDayViaApi, startAs } from './auth-helpers';
import { CSRF_HEADER, ORIGIN } from './env';
import { allowOfflineNoise, expect, test } from './fixtures';
import { skipCustomer } from './ui-helpers';

// Both tests use the same DA and the same work day, so they run in order and count relative to
// what was already recorded.
test.describe.configure({ mode: 'serial' });

type Today = { transactions: number; units: number };
const today = async (page: Page): Promise<Today> =>
  (await (await page.request.get('/api/v1/today')).json()) as Today;

async function addFirstProduct(page: Page, times: number) {
  const add = page.getByRole('button', { name: /^Tambah / }).first();
  await expect(add).toBeVisible();
  for (let i = 0; i < times; i++)
    await page
      .getByRole('button', { name: /^Tambah / })
      .first()
      .click();
}

test.describe('offline and a flaky network', () => {
  test('a sale made offline waits on the device and is sent once the signal returns', async ({
    page,
    context,
    problems,
  }, info) => {
    test.setTimeout(90_000);
    await startAs(page, info, 'baOffline');
    await openDayViaApi(page.request);
    await page.goto('/ba/jual');
    await skipCustomer(page);
    // the product list is loaded, and so cached, before the signal goes
    await expect(page.getByRole('button', { name: /^Tambah / }).first()).toBeVisible();
    await expect(page.getByLabel('Semua tersimpan')).toBeVisible();

    await context.setOffline(true);
    await addFirstProduct(page, 2);
    await page.getByRole('button', { name: 'Simpan transaksi' }).click();
    await expect(page.getByText('Tersimpan di perangkat')).toBeVisible();
    await expect(page.getByLabel('Offline, 1 menunggu terkirim')).toBeVisible();

    // nothing reached the server yet
    await context.setOffline(false);
    await expect(page.getByLabel('Semua tersimpan')).toBeVisible({ timeout: 40_000 });
    const after = await today(page);
    expect(after.transactions).toBe(1);
    expect(after.units).toBe(2);
    // the device was offline on purpose: the browser logs the requests it could not make
    allowOfflineNoise(problems);
  });

  test('a sale whose answer got lost is stored once, not twice', async ({ page }, info) => {
    test.setTimeout(90_000);
    await startAs(page, info, 'baOffline');
    const before = await today(page);

    // the server stores the sale, but the answer never arrives: the phone must try again
    let sent = 0;
    await page.route('**/api/v1/sales', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      sent++;
      if (sent === 1) {
        await route.fetch();
        return route.abort('internetdisconnected');
      }
      return route.continue();
    });

    await page.goto('/ba/jual');
    await skipCustomer(page);
    await addFirstProduct(page, 1);
    await page.getByRole('button', { name: 'Simpan transaksi' }).click();
    await expect(page.getByText('Tersimpan di perangkat')).toBeVisible();

    // send again from the sync sheet, as the phone does by itself every 15 seconds
    await page.getByLabel(/menunggu terkirim/).click();
    await page.getByRole('button', { name: 'Segarkan' }).click();
    await expect(page.getByLabel('Semua tersimpan')).toBeVisible({ timeout: 40_000 });

    expect(sent).toBeGreaterThanOrEqual(2);
    const after = await today(page);
    expect(after.transactions).toBe(before.transactions + 1);
    expect(after.units).toBe(before.units + 1);
  });

  test('the same sale posted twice with one client id returns the first result', async ({
    page,
  }, info) => {
    await startAs(page, info, 'baOffline');
    const catalogue = (await (await page.request.get('/api/v1/today')).json()) as {
      catalogue: Array<{ id: string }>;
    };
    const before = await today(page);
    const request = {
      headers: { ...CSRF_HEADER, origin: ORIGIN },
      data: {
        clientUuid: randomUUID(),
        items: [{ productId: catalogue.catalogue[0]?.id, qty: 1 }],
      },
    };
    const first = await page.request.post('/api/v1/sales', request);
    const second = await page.request.post('/api/v1/sales', request);
    expect(first.status()).toBe(201);
    expect([200, 201]).toContain(second.status());
    expect((await second.json()).id).toBe((await first.json()).id);
    expect((await today(page)).transactions).toBe(before.transactions + 1);
  });
});
