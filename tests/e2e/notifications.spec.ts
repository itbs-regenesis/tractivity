import { startAs } from './auth-helpers';
import { expect, test } from './fixtures';

// Push notifications (D147), as far as a test browser allows: the settings card, the switches that
// are saved on the server, and the polite prompt. Whether a push message really reaches a phone
// needs a real device and the browser maker's push service, so that is on the QA sheet.

test.describe('notification settings', () => {
  test('the account page has the card, and the switches of the role are saved', async ({
    page,
  }, info) => {
    await startAs(page, info, 'baView');
    await page.goto('/ba/akun');
    const card = page.getByRole('heading', { name: 'Notifikasi' });
    await expect(card).toBeVisible();
    await expect(page.getByText('Pengingat mulai kerja')).toBeVisible();
    await expect(page.getByText('Pengingat tutup hari')).toBeVisible();
    // a DA is never offered the supervisor's kinds
    await expect(page.getByText('Perlu dilihat')).toHaveCount(0);

    const close = page.getByRole('switch', { name: 'Pengingat tutup hari' });
    await expect(close).toBeChecked();
    await close.click();
    await expect(page.getByText('Pengaturan tersimpan.')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('switch', { name: 'Pengingat tutup hari' })).not.toBeChecked();
    // put it back so the account is as it was
    await page.getByRole('switch', { name: 'Pengingat tutup hari' }).click();
    await expect(page.getByRole('switch', { name: 'Pengingat tutup hari' })).toBeChecked();
  });

  test('a supervisor sees the supervisor kinds', async ({ page }, info) => {
    await startAs(page, info, 'spv');
    await page.goto('/dasbor/akun');
    await expect(page.getByRole('heading', { name: 'Notifikasi' })).toBeVisible();
    for (const label of ['DA belum mulai kerja', 'Perlu dilihat', 'Scorecard rendah']) {
      await expect(page.getByRole('switch', { name: label })).toBeVisible();
    }
    await expect(page.getByText('Pengingat mulai kerja')).toHaveCount(0);
  });
});

test.describe('the prompt', () => {
  test('is shown once on the home screen and a "later" answer is remembered', async ({
    page,
  }, info) => {
    // a browser that has not been asked yet (the test browser starts as "denied")
    await page.addInitScript(() => {
      Object.defineProperty(Notification, 'permission', { get: () => 'default' });
    });
    await startAs(page, info, 'manager');
    await page.goto('/dasbor');
    const prompt = page.getByRole('region', { name: 'Aktifkan notifikasi?' });
    await expect(prompt).toBeVisible();
    // the browser's own dialog is not opened by looking at the page
    await expect(page.getByRole('button', { name: 'Aktifkan' })).toBeVisible();
    await page.getByRole('button', { name: 'Nanti saja' }).click();
    await expect(prompt).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Aktifkan notifikasi?' })).toHaveCount(0);
  });

  test('is not shown on the other screens', async ({ page }, info) => {
    await startAs(page, info, 'spv');
    await page.goto('/dasbor/kunjungan');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Aktifkan notifikasi?' })).toHaveCount(0);
  });
});

test.describe('the production build', () => {
  test('can load the push library and answer a test with no device subscribed', async ({
    page,
  }, info) => {
    await startAs(page, info, 'baView');
    const res = await page.request.post('/api/v1/notifications/test', {
      headers: {
        origin: new URL(page.url() === 'about:blank' ? 'http://127.0.0.1:3100' : page.url()).origin,
        'x-requested-with': 'tractivity',
      },
    });
    expect(res.status()).toBe(200);
    expect((await res.json()).sent).toBe(0);
  });
});
