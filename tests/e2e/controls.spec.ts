import { startAs } from './auth-helpers';
import { expect, test } from './fixtures';

// The controls of Revision 3 (D108 to D113, D117), used the way a person uses them: the dropdown,
// the calendar, the period chips, the 20 row pages, the dashboard shell without a top bar on a
// laptop, the command menu and the help page.

test.describe('dropdown and calendar', () => {
  test('a dropdown opens a list, picks with the keyboard and shows the choice', async ({
    page,
  }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/penjualan?p=month');
    const filters = page.getByRole('region', { name: 'Saring data' });
    if (info.project.name === 'mobile') {
      await filters.getByRole('button', { name: /^Filter/ }).click();
    }
    const region = filters.getByLabel('Wilayah');
    await expect(region).toContainText('Semua wilayah');

    await region.click();
    const list = page.getByRole('listbox');
    await expect(list).toBeVisible();
    // the regions arrive from the server a moment after the page: the list fills in place
    await expect.poll(() => list.getByRole('option').count()).toBeGreaterThan(1);

    // arrow down to the first region and Enter: the list closes and the choice is in the address
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(list).toBeHidden();
    await expect(page).toHaveURL(/region=/);
    await expect(region).not.toContainText('Semua wilayah');

    // Escape closes the list and changes nothing
    const chosen = ((await region.textContent()) ?? '').trim();
    await region.click();
    await expect(list).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(list).toBeHidden();
    await expect(region).toContainText(chosen);
  });

  test('a date field opens a calendar, picks a day and closes with Escape', async ({
    page,
  }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/hari-libur');
    // the list of DA above the field arrives a moment after the page and pushes the field down;
    // a calendar opened before that is placed for the old position
    await expect(page.getByRole('checkbox').nth(1)).toBeVisible();
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    const from = page.getByLabel('Dari');
    await from.click();

    // a calendar of days (Monday first), the chosen day is pressed
    const day15 = page.locator('button[data-ymd$="-15"]').first();
    await expect(day15).toBeVisible();
    await day15.click();
    await expect(from).toContainText('15');
    await expect(page.locator('button[data-ymd]').first()).toBeHidden();

    await from.click();
    await expect(page.locator('button[data-ymd]').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('button[data-ymd]').first()).toBeHidden();
  });

  test('the period chips are toggle buttons that apply at once', async ({ page }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/penjualan');
    const filters = page.getByRole('region', { name: 'Saring data' });
    if (info.project.name === 'mobile') {
      await filters.getByRole('button', { name: /^Filter/ }).click();
    }
    const week = filters.getByRole('button', { name: '7 hari' });
    await expect(week).toHaveAttribute('aria-pressed', 'false');
    await week.click();
    await expect(week).toHaveAttribute('aria-pressed', 'true');
    await expect(page).toHaveURL(/p=7d/);
  });
});

test.describe('pages of 20', () => {
  test('a long table shows at most 20 rows and page controls that move through them', async ({
    page,
  }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/pengguna');
    const rows = page.getByRole('row');
    await expect(rows.nth(1)).toBeVisible();
    const pager = page.getByRole('navigation', { name: 'Halaman data' });
    await expect(pager, 'there are more than 20 accounts in the test data').toBeVisible();
    expect(await rows.count()).toBeLessThanOrEqual(21); // the header row and 20 accounts
    await expect(pager).toContainText('Menampilkan 1 sampai 20 dari');

    await pager.getByRole('button', { name: 'Berikutnya' }).click();
    await expect(pager).toContainText('Menampilkan 21 sampai');
    await expect(pager.getByRole('button', { name: 'Sebelumnya' })).toBeEnabled();
  });
});

test.describe('the dashboard shell', () => {
  test('a laptop has no top bar and the theme switch is under the logo; a phone has the theme button only', async ({
    page,
  }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    if (info.project.name === 'desktop') {
      await expect(page.getByRole('banner')).toHaveCount(0);
      const sidebar = page.getByRole('complementary');
      const mode = sidebar.getByRole('switch', { name: 'Mode gelap' });
      await expect(mode).toHaveAttribute('aria-checked', 'false');
      await mode.click();
      await expect(mode).toHaveAttribute('aria-checked', 'true');
      await expect
        .poll(() => page.evaluate(() => document.documentElement.dataset.theme))
        .toBe('dark');
      // the account page is the "Akun" entry of the menu that is already there
      await sidebar.getByRole('link', { name: 'Akun' }).click();
      await expect(page).toHaveURL(/\/dasbor\/akun$/);
    } else {
      const bar = page.getByRole('banner');
      await expect(bar).toBeVisible();
      await expect(bar.getByRole('button', { name: /^Tema tampilan/ })).toBeVisible();
      await expect(bar.getByRole('link', { name: 'Akun' })).toHaveCount(0);
    }
  });

  test('Ctrl K finds a page by a part of its name', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the command menu is for a keyboard');
    await startAs(page, info, 'manager');
    await page.goto('/dasbor');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.keyboard.press('Control+k');
    const search = page.getByRole('combobox', { name: 'Cari halaman atau perintah' });
    await expect(search).toBeFocused();
    await search.fill('kpi');
    await expect(page.getByRole('option')).toHaveCount(1);
    await expect(page.getByRole('option', { name: /KPI dan target/ })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/dasbor\/kpi$/);
  });
});

test.describe('help', () => {
  test('a DA opens the help page from the account page and an answer opens in place', async ({
    page,
  }, info) => {
    await startAs(page, info, 'baView');
    await page.goto('/ba/akun');
    await page.getByRole('link', { name: /Bantuan dan pertanyaan umum/ }).click();
    await expect(page).toHaveURL(/\/ba\/bantuan$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Bantuan' })).toBeVisible();

    const question = page.getByText('Bagaimana memulai hari kerja?');
    const answer = page.getByText(/lalu hitung fisik setiap produk di toko itu/);
    await expect(answer).toBeHidden();
    await question.click();
    await expect(answer).toBeVisible();
    await question.click();
    await expect(answer).toBeHidden();
  });
});
