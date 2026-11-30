import { startAs } from './auth-helpers';
import { CSRF_HEADER, ORIGIN } from './env';
import { expect, test } from './fixtures';

// Revision 9 (D167): a DA works at stores picked one by one, in any regions. The Manager picks them on
// the Pengguna page; the list and the server agree.

test.describe('the stores a DA works at', () => {
  test('a Manager picks stores in two regions for a new DA from the Pengguna page', async ({
    page,
  }, info) => {
    const project = info.project.name;
    const username = `e2e-workplaces-${project}-${Date.now().toString(36)}`;
    await startAs(page, info, 'manager');
    // a DA of its own without a main region, so no other test sees its stores change
    const made = await page.request.post('/api/v1/users', {
      headers: { ...CSRF_HEADER, origin: ORIGIN },
      data: { username, fullName: `Uji Toko Kerja ${project}`, role: 'BA' },
    });
    expect(made.status()).toBe(201);
    const da = ((await made.json()) as { user: { id: string } }).user;

    const outlets = (await (await page.request.get('/api/v1/outlets?limit=100')).json()) as {
      items: { id: string; name: string; regionName: string; isActive: boolean }[];
    };
    const active = outlets.items.filter((o) => o.isActive);
    const first = active[0];
    const second = active.find((o) => first && o.regionName !== first.regionName);
    if (!first || !second) throw new Error('the e2e database needs active stores in two regions');

    await page.goto('/dasbor/pengguna');
    await page.getByLabel('Cari nama atau pengguna').fill(username);
    const row = page.getByRole('row').filter({ hasText: username }).first();
    await expect(row).toContainText('Belum diatur');
    await row.getByRole('button', { name: /Aksi lain untuk/ }).click();
    await page.getByRole('menuitem', { name: 'Atur toko kerja' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('belum punya wilayah utama');
    for (const store of [first, second]) {
      await dialog.getByLabel('Cari toko').fill(store.name);
      await dialog
        .getByRole('checkbox', { name: new RegExp(store.name) })
        .first()
        .check();
    }
    await expect(dialog.getByRole('status')).toContainText('2 toko dipilih di 2 wilayah');
    await dialog.getByRole('button', { name: 'Simpan toko kerja' }).click();
    await expect(page.getByText(/2 toko kerja disimpan/).first()).toBeVisible();
    await expect(row).toContainText('2 toko');

    const saved = await (await page.request.get(`/api/v1/users/${da.id}/workplaces`)).json();
    expect(saved.source).toBe('ASSIGNED');
    expect(saved.outlets.map((o: { outletId: string }) => o.outletId).sort()).toEqual(
      [first.id, second.id].sort(),
    );
  });
});
