import {
  accountsFor,
  DEMO_PASSWORD,
  NEW_PASSWORD,
  signInViaApi,
  signInViaUi,
  startAs,
} from './auth-helpers';
import { expect, test } from './fixtures';

test.describe('sign in page', () => {
  test('has labelled fields, a show/hide button and a clear error for a wrong password', async ({
    page,
  }) => {
    await page.goto('/login');
    const password = page.getByLabel('Kata sandi', { exact: true });
    await expect(page.getByLabel('Nama pengguna')).toBeFocused();
    await expect(password).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Tampilkan kata sandi' }).click();
    await expect(password).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Sembunyikan kata sandi' }).click();
    await expect(password).toHaveAttribute('type', 'password');

    await page.getByLabel('Nama pengguna').fill('ba07');
    await password.fill('Salah-Banget-1');
    await page.getByRole('button', { name: 'Masuk' }).click();
    await expect(page.locator('[role=alert]:not(#__next-route-announcer__)')).toHaveText(
      'Nama pengguna atau kata sandi salah.',
    );
    await expect(page).toHaveURL(/\/login$/);
    await expect(password).toHaveValue(''); // a wrong password is not left on screen
    expect((await page.context().cookies()).some((c) => c.name === 'uriage_session')).toBe(false);
  });

  test('keeps the submit button disabled until both fields are filled', async ({ page }) => {
    await page.goto('/login');
    const submit = page.getByRole('button', { name: 'Masuk' });
    await expect(submit).toBeDisabled();
    await page.getByLabel('Nama pengguna').fill('ba07');
    await expect(submit).toBeDisabled();
    await page.getByLabel('Kata sandi', { exact: true }).fill('x');
    await expect(submit).toBeEnabled();
  });
});

test.describe("a BA's first day: temporary password, outlet choice, and sign out", () => {
  test.describe.configure({ mode: 'serial' });

  test('forces a new password with clear messages, then asks for the outlet', async ({
    page,
  }, info) => {
    const username = accountsFor(info.project.name).freshBa;
    await page.goto('/login');
    await page.getByLabel('Nama pengguna').fill(username);
    await page.getByLabel('Kata sandi', { exact: true }).fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'Masuk' }).click();

    // the temporary password sends the BA to the forced change, and nowhere else
    await expect(page).toHaveURL(/\/ganti-sandi$/);
    await expect(page.getByRole('heading', { name: 'Ganti kata sandi', level: 1 })).toBeVisible();
    await page.goto('/ba');
    await expect(page).toHaveURL(/\/ganti-sandi$/);

    const current = page.getByLabel('Kata sandi saat ini');
    const next = page.getByLabel('Kata sandi baru', { exact: true });
    const again = page.getByLabel('Ulangi kata sandi baru');
    const submit = page.getByRole('button', { name: 'Simpan kata sandi' });

    await current.fill(DEMO_PASSWORD);
    await next.fill(NEW_PASSWORD);
    await again.fill('Beda-Sandi-Ulang-1');
    await submit.click();
    await expect(page.locator('[role=alert]:not(#__next-route-announcer__)')).toHaveText(
      'Kata sandi baru dan ulangannya belum sama.',
    );

    await next.fill('pendek');
    await again.fill('pendek');
    await submit.click();
    await expect(page.locator('[role=alert]:not(#__next-route-announcer__)')).toHaveText(
      'Kata sandi baru terlalu pendek. Minimal 10 karakter.',
    );

    await next.fill('Password123');
    await again.fill('Password123');
    await submit.click();
    await expect(page.locator('[role=alert]:not(#__next-route-announcer__)')).toHaveText(
      'Kata sandi ini terlalu umum. Pilih yang lain.',
    );

    await next.fill(NEW_PASSWORD);
    await again.fill(NEW_PASSWORD);
    await submit.click();

    // password changed: no outlet yet today, so the BA is asked where they are
    await expect(page).toHaveURL(/\/ba\/outlet$/);
    await expect(page.getByRole('heading', { name: 'Pilih outlet', level: 1 })).toBeVisible();
    await expect(page.getByText('Pilih outlet dulu sebelum mulai bekerja.')).toBeVisible();
  });

  test('chooses an outlet by searching, sees it everywhere, and can switch from the header chip', async ({
    page,
  }, info) => {
    const username = accountsFor(info.project.name).freshBa;
    await signInViaUi(page, username);
    await page.goto('/ba');
    await expect(page).toHaveURL(/\/ba\/outlet$/); // still no outlet: the home asks again

    await page.getByLabel('Cari outlet atau kota').fill('bandung');
    await expect(page.getByRole('button', { name: /Guardian Mal Paris Hills/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Pantai Indah/ })).toHaveCount(0);
    await page.getByLabel('Cari outlet atau kota').fill('zzzz');
    await expect(page.getByText('Tidak ada outlet yang cocok.')).toBeVisible();
    await page.getByLabel('Cari outlet atau kota').fill('bandung');
    await page.getByRole('button', { name: /Guardian Mal Paris Hills/ }).click();

    await expect(page).toHaveURL(/\/ba$/);
    await expect(page.getByText('Guardian Mal Paris Hills').first()).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Outlet: Guardian Mal Paris Hills/ }),
    ).toBeVisible();

    // the choice survives a reload
    await page.reload();
    await expect(
      page.getByRole('button', { name: /Outlet: Guardian Mal Paris Hills/ }),
    ).toBeVisible();

    // switch from the chip: the same picker opens as a sheet, recent outlets first
    await page.getByRole('button', { name: /Outlet: Guardian Mal Paris Hills/ }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByText('Terakhir kamu pakai')).toBeVisible();
    await expect(sheet.getByRole('button', { name: /Paris Hills/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
    await sheet.getByLabel('Cari outlet atau kota').fill('medan');
    await sheet.getByRole('button', { name: /Guardian Mal Sun Medan/ }).click();
    await expect(
      page.getByRole('button', { name: /Outlet: Guardian Mal Sun Medan/ }),
    ).toBeVisible();
  });

  test('the account page shows the profile and this device, and signing out ends the session', async ({
    page,
  }, info) => {
    const username = accountsFor(info.project.name).freshBa;
    await signInViaUi(page, username);
    await page.goto('/ba/akun');
    await expect(page.getByRole('heading', { name: 'Akun', level: 1 })).toBeVisible();
    await expect(page.getByText(username, { exact: true })).toBeVisible();
    await expect(page.getByText('Beauty Advisor')).toBeVisible();
    await expect(page.getByText('Perangkat ini').first()).toBeVisible();

    await page.getByRole('button', { name: 'Keluar', exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/ba/akun');
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe('roles keep to their own screens', () => {
  test('a BA sent to /spv lands back on the BA home, and a supervisor sent to /ba on /spv', async ({
    page,
  }, info) => {
    await startAs(page, info, 'ba');
    await page.goto('/spv/master');
    await expect(page).toHaveURL(/\/ba$/);

    await page.context().clearCookies();
    await startAs(page, info, 'spv');
    await page.goto('/ba/akun');
    await expect(page).toHaveURL(/\/spv$/);
  });

  test('an API call without a session is refused with the Indonesian message', async ({
    request,
  }) => {
    const response = await request.get('/api/v1/products');
    expect(response.status()).toBe(401);
    expect((await response.json()).message).toBe('Sesi kamu berakhir. Silakan masuk lagi.');
  });
});

test.describe('sessions on several devices', () => {
  test('revoking another device from the account page signs that device out', async ({
    browser,
    page,
  }, info) => {
    const username = accountsFor(info.project.name).devicesBa;
    await signInViaApi(page.request, username);
    const other = await browser.newContext({ baseURL: 'http://127.0.0.1:3100' });
    const otherPage = await other.newPage();
    await signInViaApi(otherPage.request, username);
    await otherPage.goto('/ba/akun');
    await expect(otherPage.getByRole('heading', { name: 'Akun', level: 1 })).toBeVisible();

    await page.goto('/ba/akun');
    await expect(page.getByRole('button', { name: 'Keluarkan' }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Keluarkan' }).first().click();
    await expect(page.getByText('Perangkat dikeluarkan.')).toBeVisible();

    // whichever device was revoked, at least one of the two must now be signed out
    const results = await Promise.all([
      page.request.get('/api/v1/auth/me').then((r) => r.status()),
      otherPage.request.get('/api/v1/auth/me').then((r) => r.status()),
    ]);
    expect(results.filter((s) => s === 401)).toHaveLength(1);
    expect(results.filter((s) => s === 200)).toHaveLength(1);
    await other.close();
  });
});
