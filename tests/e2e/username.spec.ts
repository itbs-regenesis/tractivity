import { startAs } from './auth-helpers';
import { CSRF_HEADER, ORIGIN } from './env';
import { expect, test } from './fixtures';

// Revision 8, R12: the Superadmin changes the sign in name of an account; nobody else can.

test.describe('changing a username', () => {
  test('the Superadmin does it from the Pengguna page with a reason; a Manager has no such action', async ({
    page,
  }, info) => {
    const project = info.project.name;
    const oldName = `e2e-rename-${project}`;
    const newName = `e2e-renamed-${project}@regenesis.co.id`;

    await startAs(page, info, 'superadmin');
    // an SPV account of its own, so no other test loses its sign in name
    const made = await page.request.post('/api/v1/users', {
      headers: { ...CSRF_HEADER, origin: ORIGIN },
      data: { username: oldName, fullName: `Uji Ganti Nama ${project}`, role: 'SPV' },
    });
    expect(made.status()).toBe(201);

    await page.goto('/dasbor/pengguna');
    await page.getByLabel('Cari nama atau pengguna').fill(oldName);
    const row = page.getByRole('row').filter({ hasText: oldName }).first();
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: /Aksi lain untuk/ }).click();
    await page.getByRole('menuitem', { name: 'Ubah username' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('riwayat, penjualan, dan sidik jari atau wajah');
    await dialog.getByLabel('Username baru').fill(newName);
    // the reason is required
    await dialog.getByRole('button', { name: 'Ubah username' }).click();
    await expect(dialog.getByText('Wajib diisi.')).toBeVisible();
    await dialog.getByLabel('Alasan').fill('diganti ke alamat email perusahaan');
    await dialog.getByRole('button', { name: 'Ubah username' }).click();
    // a confirmation names the old and the new name and says the person signs in again
    const confirm = page.getByRole('alertdialog').or(page.getByRole('dialog').last());
    await expect(confirm).toContainText(newName);
    await expect(confirm).toContainText('masuk lagi dengan username baru');
    await confirm.getByRole('button', { name: 'Ubah username' }).last().click();
    await expect(page.getByText(/Username diubah/).first()).toBeVisible();

    await page.getByLabel('Cari nama atau pengguna').fill(newName);
    await expect(page.getByRole('row').filter({ hasText: newName }).first()).toBeVisible();

    // a Manager cannot: the action is not offered and the server refuses
    await page.context().clearCookies();
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/pengguna');
    await page.getByLabel('Cari nama atau pengguna').fill(newName);
    const same = page.getByRole('row').filter({ hasText: newName }).first();
    await expect(same).toBeVisible();
    await same.getByRole('button', { name: /Aksi lain untuk/ }).click();
    await expect(page.getByRole('menuitem', { name: 'Ubah username' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    const users = await (await page.request.get(`/api/v1/users?limit=100`)).json();
    const id = users.items.find((u: { username: string }) => u.username === newName)?.id;
    const denied = await page.request.post(`/api/v1/users/${id}/username`, {
      headers: { ...CSRF_HEADER, origin: ORIGIN },
      data: { username: 'tidak.boleh.ganti', reason: 'seharusnya ditolak' },
    });
    expect(denied.status()).toBe(403);
  });
});
