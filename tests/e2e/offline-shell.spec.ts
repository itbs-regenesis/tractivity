import type { Page } from '@playwright/test';
import { openDayViaApi, startAs } from './auth-helpers';
import { allowOfflineNoise, expect, test } from './fixtures';
import { skipCustomer } from './ui-helpers';

// R4 (D155): the DA opens the screens with no signal and records sales. These tests run against the
// production build, because the service worker behaves differently from `next dev`.

const SHELL = 'tractivity-ba-shell';
const SHELL_PATHS = ['/ba', '/ba/mulai', '/ba/jual', '/ba/traffic', '/ba/selesai', '/ba/riwayat'];

async function shellContents(page: Page): Promise<string[]> {
  return page.evaluate(async (name) => {
    if (!(await caches.has(name))) return [];
    const cache = await caches.open(name);
    return (await cache.keys()).map((request) => new URL(request.url).pathname).sort();
  }, SHELL);
}

async function queued(page: Page) {
  return page.evaluate(
    () =>
      new Promise<
        Array<{
          id: string;
          kind: string;
          status: string;
          payload: { clientUuid: string; clientTime: string };
        }>
      >((resolve) => {
        const open = indexedDB.open('tractivity');
        open.onsuccess = () => {
          const request = open.result
            .transaction('outbox', 'readonly')
            .objectStore('outbox')
            .getAll();
          request.onsuccess = () => resolve(request.result);
        };
      }),
  );
}

async function addFirstProduct(page: Page) {
  const add = page.getByRole('button', { name: /^Tambah / }).first();
  await expect(add).toBeVisible();
  await add.click();
}

// the last test signs out, which ends the session the other two use
test.describe.configure({ mode: 'serial' });

test.describe('the DA app with no signal', () => {
  test('opens the sale form offline and records two sales that arrive once each, with their own times', async ({
    page,
    context,
    problems,
  }, info) => {
    test.setTimeout(150_000);
    await startAs(page, info, 'baShell');
    await openDayViaApi(page.request);

    // online: open the sale form once. The service worker keeps the six DA documents.
    await page.goto('/ba/jual');
    await skipCustomer(page);
    await expect(page.getByRole('button', { name: /^Tambah / }).first()).toBeVisible();
    await expect(page.getByLabel('Semua tersimpan')).toBeVisible();
    await expect
      .poll(() => shellContents(page), { timeout: 30_000, message: 'the shell is kept' })
      .toEqual([...SHELL_PATHS].sort());
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
      .toBe(true);

    const before = (await (await page.request.get('/api/v1/today')).json()) as {
      transactions: number;
      units: number;
    };

    // the signal goes. A NEW page load of the sale form still works.
    await context.setOffline(true);
    await page.goto('/ba/jual').catch(() => {
      // Chromium may report the offline navigation as failed even when the worker answered
    });
    await expect(page.getByRole('heading', { name: 'Kamu sedang offline' })).toHaveCount(0);
    await skipCustomer(page);
    await addFirstProduct(page);
    await page.getByRole('button', { name: 'Simpan transaksi' }).click();
    await expect(page.getByText('Tersimpan di perangkat')).toBeVisible();

    await page.getByRole('button', { name: 'Catat transaksi lagi' }).click();
    await skipCustomer(page);
    await addFirstProduct(page);
    await addFirstProduct(page);
    await page.getByRole('button', { name: 'Simpan transaksi' }).click();
    await expect(page.getByLabel('Offline, 2 menunggu terkirim')).toBeVisible();

    // both sales wait on the device, each with its own client id and its own time
    const waiting = (await queued(page)).filter((i) => i.kind === 'sale');
    expect(waiting).toHaveLength(2);
    expect(new Set(waiting.map((i) => i.payload.clientUuid)).size).toBe(2);
    const times = waiting.map((i) => i.payload.clientTime).sort();
    expect(new Date(times[0] as string).getTime()).toBeLessThanOrEqual(
      new Date(times[1] as string).getTime(),
    );

    // other DA screens open offline too
    for (const path of ['/ba', '/ba/traffic', '/ba/riwayat']) {
      await page.goto(path).catch(() => undefined);
      await expect(page.getByRole('heading', { name: 'Kamu sedang offline' })).toHaveCount(0);
      await expect(page.getByRole('navigation').first()).toBeVisible();
    }

    // the signal returns: both arrive, once each, with the times the device wrote down
    await context.setOffline(false);
    await page.goto('/ba/jual');
    await expect(page.getByLabel('Semua tersimpan')).toBeVisible({ timeout: 60_000 });
    const read = async () =>
      (await (await page.request.get('/api/v1/today')).json()) as {
        transactions: number;
        units: number;
      };
    await expect
      .poll(async () => (await read()).transactions, { timeout: 60_000 })
      .toBe(before.transactions + 2);
    const after = await read();
    expect(after.units).toBe(before.units + 3);

    const sales = (await (
      await page.request.get('/api/v1/sales', { params: { limit: '50' } })
    ).json()) as { items: Array<{ clientTime: string | null; serverTime: string }> };
    for (const t of times) {
      const hits = sales.items.filter(
        (s) => s.clientTime && new Date(s.clientTime).getTime() === new Date(t).getTime(),
      );
      // once each, and with the time the device wrote down, not the time it arrived
      expect(hits, `sale of ${t}`).toHaveLength(1);
      expect(
        new Date((hits[0] as { serverTime: string }).serverTime).getTime(),
      ).toBeGreaterThanOrEqual(new Date(t).getTime());
    }

    // a second sync of the same queue creates nothing new
    await page.reload();
    await expect(page.getByLabel('Semua tersimpan')).toBeVisible();
    const again = (await (await page.request.get('/api/v1/today')).json()) as {
      transactions: number;
    };
    expect(again.transactions).toBe(after.transactions);
    allowOfflineNoise(problems);
  });

  test('keeps nothing of the person in the shell, and nothing but the six DA routes', async ({
    page,
    browser,
  }, info) => {
    test.setTimeout(90_000);
    await startAs(page, info, 'baShell');
    await page.goto('/ba/jual');
    await expect
      .poll(() => shellContents(page), { timeout: 30_000 })
      .toEqual([...SHELL_PATHS].sort());

    const me = (await (await page.request.get('/api/v1/auth/me')).json()) as {
      id: string;
      username: string;
      fullName: string;
    };
    for (const path of SHELL_PATHS) {
      const html = await (await page.request.get(path)).text();
      expect(html, path).not.toContain(me.id);
      expect(html, path).not.toContain(me.username);
      expect(html, path).not.toContain(me.fullName);
    }

    // another DA gets the same documents: nothing in them depends on who asked
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await startAs(otherPage, info, 'baView');
    const mine = await (await page.request.get('/ba/jual')).text();
    const theirs = await (await otherPage.request.get('/ba/jual')).text();
    // the nonce differs on every request, and where the server splits its stream into chunks depends on
    // timing once a document is over 16 KB: the glue between two chunks is not part of the content
    const plain = (html: string) =>
      html
        .replace(/nonce="[^"]*"/g, '')
        .replace(/"nonce":"[^"]*"/g, '')
        .replace(/\\"nonce\\":\\"[^"\\]*\\"/g, '')
        .replace(/"\]\)<\/script><script\s*>self\.__next_f\.push\(\[1,"/g, '');
    expect(plain(theirs).length).toBe(plain(mine).length);
    await other.close();
  });

  test('signing out empties the shell, and the account page is never kept', async ({
    page,
  }, info) => {
    test.setTimeout(90_000);
    await startAs(page, info, 'baShell');
    await page.goto('/ba/jual');
    await expect.poll(() => shellContents(page), { timeout: 30_000 }).not.toEqual([]);
    await page.goto('/ba/akun');
    expect(await shellContents(page)).not.toContain('/ba/akun');

    await page.getByRole('button', { name: 'Keluar' }).click();
    const confirm = page.getByRole('dialog').getByRole('button', { name: /^Ya, keluar/ });
    if (await confirm.isVisible().catch(() => false)) await confirm.click();
    await expect(page).toHaveURL(/\/login/);
    expect(await shellContents(page)).toEqual([]);
  });
});
