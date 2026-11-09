import { randomUUID } from 'node:crypto';
import { accountFor, openDayViaApi, startAs } from './auth-helpers';
import { CSRF_HEADER, ORIGIN } from './env';
import { expect, test } from './fixtures';
import { chooseMonth, dialog, loginViaForm, skipCustomer } from './ui-helpers';

// Every important action asks first, says what will happen, and uses a specific verb. Quick
// reversible things use a toast with a way back. Nothing here is a browser dialog.

test.describe('signing out', () => {
  test('asks first, can be cancelled, and then leaves', async ({ page }, info) => {
    await loginViaForm(page, accountFor(info, 'baQueue'));
    await page.goto('/ba/akun');
    const out = page.getByRole('button', { name: 'Keluar', exact: true });

    await out.click();
    await expect(dialog(page)).toBeVisible();
    await expect(
      dialog(page).getByRole('heading', { name: 'Keluar dari Tractivity?' }),
    ).toBeVisible();
    await expect(dialog(page)).toContainText('Kamu perlu masuk lagi');
    // the safe choice has the focus, and Esc is a cancel
    await expect(dialog(page).getByRole('button', { name: 'Batal' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(out).toBeFocused(); // focus goes back to what opened it
    await expect(page).toHaveURL(/\/ba\/akun$/);

    await out.click();
    await dialog(page).getByRole('button', { name: 'Ya, keluar' }).click();
    await expect(page).toHaveURL(/\/login/);
  });

  test('says how many records still wait on the device, and what leaving does to them', async ({
    page,
  }, info) => {
    await loginViaForm(page, accountFor(info, 'baQueue'));
    await openDayViaApi(page.request);
    // the answer to the first sale never arrives, so it stays in the queue of the device
    await page.route('**/api/v1/sales', (route) => route.abort('internetdisconnected'));
    await page.goto('/ba/jual');
    await skipCustomer(page);
    await page
      .getByRole('button', { name: /^Tambah / })
      .first()
      .click();
    await page.getByRole('button', { name: 'Simpan transaksi' }).click();
    await expect(page.getByText('Tersimpan di perangkat')).toBeVisible();

    await page.goto('/ba/akun');
    await page.getByRole('button', { name: 'Keluar', exact: true }).click();
    const box = dialog(page);
    await expect(
      box.getByRole('heading', { name: 'Masih ada data yang belum terkirim' }),
    ).toBeVisible();
    await expect(box).toContainText('Ada 1 catatan menunggu terkirim');
    await expect(box).toContainText('tetap tersimpan di tablet ini');
    await expect(box.getByRole('button', { name: 'Tunggu sinkron' })).toBeVisible();
    await expect(box.getByRole('button', { name: 'Keluar tetap' })).toBeVisible();

    // waiting sends it once the signal is there: the dialog leaves and a toast says so
    await page.unroute('**/api/v1/sales');
    await box.getByRole('button', { name: 'Tunggu sinkron' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Semua data sudah tersimpan' }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/ba\/akun$/); // it did not leave
  });
});

test.describe('an expired session', () => {
  test('shows a dialog instead of throwing the person to the sign in page', async ({
    page,
  }, info) => {
    await loginViaForm(page, accountFor(info, 'baQueue'));
    await page.goto('/ba');
    // the server ends the session behind the back of the page
    const ended = await page.request.post('/api/v1/auth/logout', {
      headers: { ...CSRF_HEADER, origin: ORIGIN },
    });
    expect(ended.ok()).toBe(true);
    // the page may notice by itself (it polls) before this click is made: either way the dialog comes
    await page
      .getByRole('link', { name: 'Performa', exact: true })
      .click({ timeout: 4_000 })
      .catch(() => undefined);
    await expect(dialog(page).getByRole('heading', { name: 'Sesi berakhir' })).toBeVisible();
    await expect(dialog(page)).toContainText('tetap tersimpan di perangkat ini');
    // on the page that noticed it offers to sign in again; after a redirect it only explains
    await dialog(page)
      .getByRole('button', { name: /^(Masuk lagi|Mengerti)$/ })
      .click();
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe('toasts', () => {
  test('say when the connection goes and comes back, and leave by themselves', async ({
    page,
    context,
  }, info) => {
    await startAs(page, info, 'baView');
    await page.goto('/ba');
    await expect(page.getByLabel('Semua tersimpan')).toBeVisible();
    const region = page.getByRole('region', { name: 'Pemberitahuan' });

    await context.setOffline(true);
    await expect(
      region.getByRole('status').filter({ hasText: 'Kamu sedang offline' }),
    ).toBeVisible();
    await context.setOffline(false);
    await expect(region.getByRole('status').filter({ hasText: 'Kembali online' })).toBeVisible();
    // gone after about four seconds
    await expect(region.getByRole('status')).toHaveCount(0, { timeout: 9_000 });
  });
});

test.describe('KPI and target forms (Manager)', () => {
  test('saving asks first and says which date it applies from; cancelling saves nothing', async ({
    page,
  }, info) => {
    await startAs(page, info, 'manager');
    const name = `KPI uji ${randomUUID().slice(0, 8)}`;
    await page.goto('/dasbor/kpi');
    await page.getByRole('button', { name: 'KPI baru' }).click();
    await dialog(page).getByLabel('Nama KPI').fill(name);
    await dialog(page).getByRole('button', { name: 'Simpan', exact: true }).click();

    const ask = page.getByRole('dialog').last();
    await expect(ask.getByRole('heading', { name: `Simpan KPI "${name}"?` })).toBeVisible();
    await expect(ask).toContainText('Periode yang sudah lewat tidak berubah');
    await ask.getByRole('button', { name: 'Batal' }).click();
    // nothing was saved
    const list = await (await page.request.get('/api/v1/kpis')).json();
    expect(list.items.some((k: { name: string }) => k.name === name)).toBe(false);

    await dialog(page).getByRole('button', { name: 'Simpan', exact: true }).click();
    await page.getByRole('button', { name: 'Simpan KPI', exact: true }).click();
    await expect(
      page
        .getByRole('region', { name: 'Pemberitahuan' })
        .getByRole('status')
        .filter({ hasText: 'Tersimpan' }),
    ).toBeVisible();
    const after = await (await page.request.get('/api/v1/kpis')).json();
    expect(after.items.some((k: { name: string }) => k.name === name)).toBe(true);
  });

  test('leaving a form with typed changes asks whether to throw them away', async ({
    page,
  }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/kpi');
    await page.getByRole('button', { name: 'KPI baru' }).click();
    await dialog(page).getByLabel('Nama KPI').fill('belum selesai');
    await dialog(page).getByRole('button', { name: 'Batal' }).click();

    const ask = page.getByRole('dialog').last();
    await expect(ask.getByRole('heading', { name: 'Buang perubahan?' })).toBeVisible();
    await ask.getByRole('button', { name: 'Lanjut mengisi' }).click();
    await expect(dialog(page).getByLabel('Nama KPI')).toHaveValue('belum selesai');

    await page.keyboard.press('Escape'); // also guarded
    await expect(page.getByRole('heading', { name: 'Buang perubahan?' })).toBeVisible();
    await page.getByRole('button', { name: 'Ya, buang' }).click();
    await expect(dialog(page)).toHaveCount(0);
  });

  test('an untouched form closes at once, without a question', async ({ page }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/kpi');
    await page.getByRole('button', { name: 'KPI baru' }).click();
    await dialog(page).getByRole('button', { name: 'Batal' }).click();
    await expect(dialog(page)).toHaveCount(0);
  });
});

test.describe('settings (Manager)', () => {
  test('asks before saving, and warns before leaving with unsaved changes', async ({
    page,
  }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/pengaturan');
    const field = page.getByLabel(/Batal tanpa alasan selama/);
    await expect(field).toBeVisible();
    const before = await field.inputValue();
    await field.fill(String(Number(before) + 1));

    // following a link asks first
    await page.getByRole('link', { name: 'Ringkasan', exact: true }).first().click();
    await expect(page.getByRole('heading', { name: 'Buang perubahan?' })).toBeVisible();
    await page.getByRole('button', { name: 'Lanjut mengisi' }).click();
    await expect(page).toHaveURL(/\/dasbor\/pengaturan/);

    await page.getByRole('button', { name: 'Simpan pengaturan' }).click();
    await expect(page.getByRole('heading', { name: 'Simpan pengaturan?' })).toBeVisible();
    await page.getByRole('button', { name: 'Batal' }).click();
    const kept = await (await page.request.get('/api/v1/settings')).json();
    expect(String(kept.cancel_window_minutes)).toBe(before);

    await page.getByRole('button', { name: 'Simpan pengaturan' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Simpan pengaturan' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Pengaturan tersimpan' }),
    ).toBeVisible();
    // put it back so other tests meet the default
    await field.fill(before);
    await page.getByRole('button', { name: 'Simpan pengaturan' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Simpan pengaturan' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Pengaturan tersimpan' }).last(),
    ).toBeVisible();
  });
});

test.describe('accounts (Manager)', () => {
  test('switching an account off asks first and says what it means', async ({ page }, info) => {
    await startAs(page, info, 'manager');
    const username = accountFor(info, 'baDeact');
    await page.goto('/dasbor/pengguna');
    await page.getByLabel('Cari nama atau pengguna').fill(username);
    const row = page.getByRole('row').filter({ hasText: username });
    await expect(row).toBeVisible();
    // the account's actions: Ubah is on the row, the rest are in its "more" menu
    await row.getByRole('button', { name: /^Aksi lain untuk/ }).click();
    await page.getByRole('menuitem', { name: 'Nonaktifkan' }).click();

    const ask = page.getByRole('dialog');
    await expect(ask.getByRole('heading', { name: /^Nonaktifkan akun / })).toBeVisible();
    await expect(ask).toContainText('semua perangkatnya keluar');
    await ask.getByRole('button', { name: 'Batal' }).click();
    await expect(row.getByText('Aktif', { exact: true })).toBeVisible();

    await row.getByRole('button', { name: /^Aksi lain untuk/ }).click();
    await page.getByRole('menuitem', { name: 'Nonaktifkan' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Ya, nonaktifkan' }).click();
    await expect(row.getByText('Nonaktif', { exact: true })).toBeVisible();
  });
});

test.describe('days off (Manager)', () => {
  test('removing a mark asks first and then says it is done', async ({ page }, info) => {
    await startAs(page, info, 'manager');
    const bas = await (await page.request.get('/api/v1/users?role=BA&limit=100')).json();
    const ba = bas.items.find(
      (b: { username: string }) => b.username === accountFor(info, 'baView'),
    );
    const day = new Date(Date.now() + 86_400_000 * 3).toISOString().slice(0, 10);
    // one reason per project: the phone and the desktop run at the same time on the same day
    const reason = `uji hapus tanda ${info.project.name}`;
    const made = await page.request.post('/api/v1/non-working', {
      headers: { ...CSRF_HEADER, origin: ORIGIN },
      data: { baIds: [ba.id], from: day, to: day, reason },
    });
    expect(made.ok()).toBe(true);

    await page.goto('/dasbor/hari-libur');
    // the page opens on this month; only a mark that falls in another month needs the month field
    const shown = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' }).slice(0, 7);
    if (day.slice(0, 7) !== shown) {
      await chooseMonth(page, page.getByLabel(/^Bulan/), day.slice(0, 7));
    }
    const row = page.getByRole('row').filter({ hasText: reason });
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: /Hapus tanda/ }).click();
    const ask = page.getByRole('dialog');
    await expect(
      ask.getByRole('heading', { name: 'Hapus tanda hari tidak bekerja?' }),
    ).toBeVisible();
    await ask.getByRole('button', { name: 'Batal' }).click();
    await expect(row).toBeVisible();

    await row.getByRole('button', { name: /Hapus tanda/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Ya, hapus tanda' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Tanda dihapus' })).toBeVisible();
    await expect(row).toHaveCount(0);
  });
});

test.describe('flags (Manager)', () => {
  test('ignoring a flag needs no dialog: a toast offers to undo it', async ({ page }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/perhatian');
    const ignore = page.getByRole('button', { name: 'Abaikan' }).first();
    await expect(ignore).toBeVisible();
    await ignore.click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const toast = page.getByRole('status').filter({ hasText: 'Ditandai diabaikan' });
    await expect(toast).toBeVisible();
    await toast.getByRole('button', { name: 'Urungkan' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Dikembalikan' })).toBeVisible();
  });
});
