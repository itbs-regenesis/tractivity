import { accountFor, startAs } from './auth-helpers';
import { CSRF_HEADER, ORIGIN } from './env';
import { expect, test } from './fixtures';

// Revision 8, R7: a day off means no obligation and no alert. The DA sees "Hari ini libur", the
// supervisor sees "Libur" in the activity feed, and the Manager can set a day off for everybody.

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' });

test.describe('the holiday scheme', () => {
  test.describe.configure({ mode: 'serial' });

  test('a DA with the day off sees that nothing needs to be filled in, and may still work', async ({
    page,
  }, info) => {
    // the Manager marks today as a day off for this DA
    await startAs(page, info, 'manager');
    const bas = await (await page.request.get('/api/v1/users?role=BA&limit=100')).json();
    const ba = bas.items.find(
      (b: { username: string }) => b.username === accountFor(info, 'baOff'),
    );
    const made = await page.request.post('/api/v1/non-working', {
      headers: { ...CSRF_HEADER, origin: ORIGIN },
      data: { baIds: [ba.id], from: today(), to: today(), reason: 'cuti uji' },
    });
    expect(made.status()).toBe(201);

    await page.context().clearCookies();
    await startAs(page, info, 'baOff');
    await page.goto('/ba');
    await expect(page.getByText('Hari ini libur')).toBeVisible();
    await expect(page.getByText(/Hari libur: tidak ada yang perlu diisi/)).toBeVisible();
    // no nagging start button, but working anyway stays possible
    await expect(page.getByRole('link', { name: 'Mulai hari kerja' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Tetap bekerja hari ini' }).click();
    await expect(page).toHaveURL(/\/ba\/mulai/);
    await expect(page.getByText(/Membuka hari kerja tidak wajib/)).toBeVisible();
  });

  test('the supervisor sees Libur in the activity feed but cannot change days off', async ({
    page,
  }, info) => {
    await startAs(page, info, 'spv');
    await page.goto('/dasbor/aktivitas');
    await expect(page.getByRole('heading', { level: 1, name: 'Aktivitas' })).toBeVisible();
    await expect(page.getByText(/libur \(cuti uji\)/).first()).toBeVisible();
    await page.goto('/dasbor/hari-libur');
    await expect(page.getByText('Hanya Manager yang bisa menandai')).toBeVisible();
    const denied = await page.request.post('/api/v1/non-working', {
      headers: { ...CSRF_HEADER, origin: ORIGIN },
      data: { baIds: [], allDa: true, from: today(), to: today(), reason: 'seharusnya ditolak' },
    });
    expect(denied.status()).toBe(403);
  });

  test('the Manager form offers a day off for every DA and warns about a past date', async ({
    page,
  }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/hari-libur');
    await expect(page.getByText(/Hari libur: tidak ada yang perlu diisi/).first()).toBeVisible();
    const everyone = page.getByLabel('Libur untuk semua DA');
    await everyone.check();
    // the list of single DA goes away when everybody is chosen
    await expect(page.getByLabel('Pilih semua DA yang tampil')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Tandai', exact: true })).toBeDisabled();
    await page.getByLabel('Alasan').first().fill('libur nasional uji');
    await expect(page.getByRole('button', { name: 'Tandai', exact: true })).toBeEnabled();
    // nothing is saved here: a real "all DA" mark would touch every demo DA of the shared test database
    await everyone.uncheck();
    await expect(page.getByLabel('Pilih semua DA yang tampil')).toBeVisible();
  });
});
