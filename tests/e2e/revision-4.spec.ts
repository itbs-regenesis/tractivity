import { accountFor, startAs } from './auth-helpers';
import { expect, test } from './fixtures';
import { loginViaForm, pickOption, setScheme } from './ui-helpers';

// Revision 4 end to end: live store stock, the scorecard (with a photo), the classification builder,
// the activity feed, the work shift and the two new Data Traffic notes, the Superadmin pages, and
// the visual rules of the GSM round (wordmark colour, green scrollbar, clock, steady table rows).

// A 1x1 PNG, the smallest real picture there is.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const LOGO_GREEN = 'rgb(23, 165, 127)';

test.describe('live store stock', () => {
  test('every store, the status words, and a per product view with transfer hints', async ({
    page,
  }, info) => {
    await startAs(page, info, 'spv');
    await page.goto('/dasbor/stok-realtime');
    await expect(page.getByRole('heading', { level: 1, name: 'Stok realtime' })).toBeVisible();
    await expect(page.getByText('Toko dipantau')).toBeVisible();
    await expect(page.getByText('Angka adalah perkiraan')).toBeVisible();
    await expect(page.getByRole('table').first()).toBeVisible();

    await page.getByRole('button', { name: 'Per produk' }).click();
    await pickOption(page, page.getByLabel('Pilih produk'), { index: 1 });
    await expect(page.getByRole('heading', { name: 'Saran pemindahan stok' })).toBeVisible();
    await expect(page.getByText(/Dari toko yang stoknya berlebih/)).toBeVisible();
  });
});

test.describe('scorecard', () => {
  test.describe.configure({ mode: 'serial' });

  test('the SPV fills the form with a photo, then reads the record', async ({ page }, info) => {
    await startAs(page, info, 'spv');
    await page.goto('/dasbor/scorecard/baru');
    await expect(page.getByRole('heading', { level: 1, name: 'Isi scorecard' })).toBeVisible();

    // the required questions are checked before anything is sent
    await page.getByRole('button', { name: 'Simpan scorecard' }).click();
    await expect(page.getByText('Pilih toko dulu.')).toBeVisible();

    const store = await pickOption(page, page.getByLabel('Toko yang dinilai'), { index: 1 });
    for (const key of [
      'planogram_sesuai',
      'header_logo',
      'hero_eye_level',
      'price_tag',
      'tester_tersedia',
      'stok_lengkap',
      'ada_promosi',
    ]) {
      await page.locator(`#q-${key}`).getByRole('button', { name: 'Ya' }).click();
    }
    await page.locator('#q-stok_lengkap').getByRole('button', { name: 'Tidak' }).click();
    await page.getByRole('button', { name: 'Simpan scorecard' }).click();
    await expect(page.getByText('Lengkapi dulu isian yang wajib.')).toBeVisible();

    await page
      .locator('#q-foto_planogram input[type="file"]')
      .setInputFiles({ name: 'rak.png', mimeType: 'image/png', buffer: PNG });
    await expect(page.locator('#q-foto_planogram img')).toBeVisible();
    await page.getByLabel('Catatan perihal planogram').fill('Header belum dipasang di rak kiri.');
    await page.getByLabel('Estimasi traffic store area Derma di weekday').fill('180');
    for (const brand of ['LRP', 'BIODERMA', 'CETAPHIL', 'LABORE', 'ERHA']) {
      await pickOption(page, page.getByLabel(new RegExp(`: ${brand}$`)), { index: 2 });
    }
    await page.getByRole('button', { name: 'Simpan scorecard' }).click();

    await expect(page).toHaveURL(/\/dasbor\/scorecard\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: /^Scorecard / })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(store.split(' (')[0] ?? '');
    await expect(page.getByText('Header belum dipasang di rak kiri.')).toBeVisible();
    await expect(page.getByText('180')).toBeVisible();
    // the picture comes from the app after a sign in check, and it is a real image
    const photo = page.locator('img[alt="rak.png"]');
    await expect(photo).toBeVisible();
    await expect
      .poll(() => photo.evaluate((img) => (img as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);

    await page.getByRole('link', { name: 'Kembali ke daftar' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Scorecard toko' })).toBeVisible();
    await expect(page.getByText(store.split(' (')[0] ?? '').first()).toBeVisible();
    // an SPV does not edit the questions
    await expect(page.getByRole('link', { name: 'Atur pertanyaan' })).toHaveCount(0);
  });

  test('a picture that is not a picture is refused by the server', async ({
    page,
    problems,
  }, info) => {
    await startAs(page, info, 'spv');
    await page.goto('/dasbor/scorecard/baru');
    const response = await page.evaluate(async () => {
      const form = new FormData();
      form.set(
        'data',
        JSON.stringify({
          clientUuid: crypto.randomUUID(),
          outletId: crypto.randomUUID(),
          answers: {},
        }),
      );
      form.append(
        'photo:foto_planogram',
        new File(['<html><script>alert(1)</script></html>'], 'x.jpg', { type: 'image/jpeg' }),
      );
      const result = await fetch('/api/v1/scorecards', {
        method: 'POST',
        headers: { 'x-requested-with': 'tractivity' },
        body: form,
      });
      return { status: result.status };
    });
    // not stored as a picture: refused (unknown store, wrong file, or missing answers), never 201
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBeLessThan(500);
    problems.length = 0; // the browser logs the refusal (415) as a console line
  });

  test('the Manager adds a question and the SPV finds it on the form', async ({ page }, info) => {
    const question = `Apakah ada standee baru? (uji ${info.project.name})`;
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/scorecard');
    await page.getByRole('link', { name: 'Atur pertanyaan' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Pertanyaan scorecard' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Tambah pertanyaan' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Pertanyaan', { exact: true }).fill(question);
    await pickOption(page, dialog.getByLabel(/^Bagian/), 'Bagian baru...');
    await dialog.getByPlaceholder('Nama bagian baru').fill('Promosi');
    await dialog.getByRole('button', { name: 'Simpan' }).click();
    await expect(page.getByText('Pertanyaan tersimpan')).toBeVisible();
    await expect(page.getByText(question).first()).toBeVisible();

    await page.context().clearCookies();
    await startAs(page, info, 'spv');
    await page.goto('/dasbor/scorecard/baru');
    await expect(page.getByText(question).first()).toBeVisible();
  });
});

test.describe('store classification builder', () => {
  test.describe.configure({ mode: 'serial' });

  test('the Manager defines a variable, a class and a rule, sets a value, and sees why', async ({
    page,
  }, info) => {
    const tag = info.project.name === 'mobile' ? 'M' : 'D';
    const variable = `Penjualan per hari (uji ${tag})`;
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/klasifikasi');
    await expect(page.getByRole('heading', { level: 1, name: 'Klasifikasi toko' })).toBeVisible();

    // a manual number variable
    await page.getByRole('tab', { name: 'Variabel' }).click();
    await page.getByRole('button', { name: 'Tambah variabel' }).click();
    let dialog = page.getByRole('dialog');
    await dialog.getByLabel('Nama variabel').fill(variable);
    await dialog.getByRole('button', { name: 'Simpan' }).click();
    await expect(page.getByText('Variabel tersimpan')).toBeVisible();
    await expect(page.getByRole('cell', { name: variable }).first()).toBeVisible();

    // a class with one rule on that variable
    await page.getByRole('tab', { name: 'Kelas dan aturan' }).click();
    await page.getByRole('button', { name: 'Tambah kelas' }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByLabel('Kode kelas').fill(`S${tag}`);
    await dialog.getByLabel('Nama kelas').fill(`Super uji ${tag}`);
    await dialog.getByLabel(/^Peringkat/).fill('900');
    await dialog.getByRole('button', { name: 'Simpan' }).click();
    await expect(page.getByText('Kelas tersimpan')).toBeVisible();

    const card = page.locator('section').filter({ hasText: `Super uji ${tag}` });
    await card.getByRole('button', { name: 'Tambah aturan' }).click();
    dialog = page.getByRole('dialog');
    await dialog.getByLabel('Nama aturan').fill(`Penjualan tinggi ${tag}`);
    await pickOption(page, dialog.getByLabel('Variabel'), variable);
    await dialog.getByLabel('Nilai', { exact: true }).fill('100');
    // R6: a rule is looked at before it is saved
    await dialog.getByRole('button', { name: 'Periksa dampak' }).click();
    await expect(dialog.getByRole('region', { name: 'Dampak aturan ini' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Simpan aturan' }).click();
    await expect(page.getByText('Aturan tersimpan')).toBeVisible();
    await expect(page.getByText(`${variable} minimal 100`)).toBeVisible();

    // a value for one store
    await page.getByRole('tab', { name: 'Nilai manual' }).click();
    // each project sets the value of a store of its own, so the two rules never meet
    const store = tag === 'M' ? 'Outlet Contoh A1' : 'Outlet Contoh A2';
    const input = page.getByRole('textbox', { name: `${variable}, ${store}` });
    await input.fill('150');
    await input.press('Enter');
    await expect(
      page.getByRole('row').filter({ hasText: store }).getByText('Tersimpan'),
    ).toBeVisible();

    // that store is now in class SS, and the reason is shown rule by rule
    await page.getByRole('tab', { name: 'Hasil' }).click();
    await expect(page.getByLabel('Jumlah toko per kelas')).toContainText(`S${tag}`);
    // the table starts sorted by class, A to Z; one click puts the highest classes first
    await page.getByRole('columnheader', { name: 'Kelas' }).getByRole('button').click();
    await page
      .getByRole('row')
      .filter({ has: page.getByText(`S${tag}`, { exact: true }) })
      .first()
      .getByRole('button', { name: 'Mengapa' })
      .click();
    dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(`kelas S${tag}`);
    await expect(dialog).toContainText(`Penjualan tinggi ${tag}`);
    await expect(dialog).toContainText('Cocok');
  });

  test('an SPV sets a class by hand, it beats the rules, shows as manual and can be taken back', async ({
    page,
  }, info) => {
    const store = info.project.name === 'mobile' ? 'Outlet Contoh B1' : 'Outlet Contoh B2';
    await startAs(page, info, 'spv');
    await page.goto('/dasbor/klasifikasi-manual');
    await expect(page.getByRole('heading', { level: 1, name: 'Klasifikasi manual' })).toBeVisible();
    await page.getByLabel('Cari toko').fill(store);
    const row = page.getByRole('row').filter({ hasText: store });
    await expect(row).toBeVisible();
    await pickOption(page, row.getByLabel(`Kelas manual untuk ${store}`), { index: 1 });
    await row.getByLabel(`Catatan untuk ${store}`).fill('Dipilih setelah kunjungan');
    await row.getByRole('button', { name: 'Simpan' }).click();
    await expect(page.getByText('Kelas tersimpan')).toBeVisible();
    await expect(row.getByText(/Dipilih oleh/)).toBeVisible();

    // the results page marks it, and the explanation says it was chosen by hand
    await page.goto('/dasbor/klasifikasi');
    await page.getByLabel('Cari toko').fill(store);
    const result = page.getByRole('row').filter({ hasText: store });
    await expect(result.getByText('Manual', { exact: true })).toBeVisible();
    await result.getByRole('button', { name: 'Mengapa' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('dipilih manual oleh');
    await expect(dialog.getByText('Cara kerja klasifikasi')).toBeVisible();
    await dialog.getByRole('button', { name: 'Tutup' }).first().click();

    // taken back: the class follows the rules again
    await page.goto('/dasbor/klasifikasi-manual');
    await page.getByLabel('Cari toko').fill(store);
    const again = page.getByRole('row').filter({ hasText: store });
    await pickOption(page, again.getByLabel(`Kelas manual untuk ${store}`), 'Ikuti aturan');
    await again.getByRole('button', { name: 'Simpan' }).click();
    await expect(page.getByText('Kelas tersimpan')).toBeVisible();
    await expect(again.getByText(/Dipilih oleh/)).toHaveCount(0);
  });

  test('a DA cannot open the manual class page or its API', async ({ page }, info) => {
    await startAs(page, info, 'baView');
    const res = await page.request.get('/api/v1/classification/manual');
    expect(res.status()).toBe(403);
  });

  test('an SPV reads the results but has no builder', async ({ page }, info) => {
    await startAs(page, info, 'spv');
    await page.goto('/dasbor/klasifikasi');
    await expect(page.getByRole('heading', { level: 1, name: 'Klasifikasi toko' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Variabel' })).toHaveCount(0);
    const config = await page.request.get('/api/v1/classification/config');
    expect(config.status()).toBe(403);
  });
});

test.describe('work shift and the two Data Traffic notes', () => {
  test.describe.configure({ mode: 'serial' });

  test('the DA must choose a shift; the notes reach the Manager', async ({
    page,
    context,
  }, info) => {
    await startAs(page, info, 'baShift');
    await page.goto('/ba/mulai');
    const next = page.getByRole('button', { name: 'Hitung stok awal' });
    await page.getByRole('radio').first().check();
    // an outlet alone is not enough
    await expect(next).toBeDisabled();
    await expect(page.getByText('Pilih shift', { exact: true })).toBeVisible();
    await expect(page.getByRole('radio', { name: /Pagi/ })).toBeVisible();
    await expect(page.getByRole('radio', { name: /Middle/ })).toBeVisible();
    await page.getByRole('radio', { name: /Siang/ }).check();
    await expect(next).toBeEnabled();
    await next.click();
    await page.getByRole('button', { name: 'Isi sisanya 0' }).click();
    await page.getByRole('button', { name: 'Mulai hari kerja' }).click();

    await expect(page).toHaveURL(/\/ba$/);
    await expect(page.getByText(/shift Siang/)).toBeVisible();

    await page.goto('/ba/traffic');
    await page.getByLabel('Orang yang datang ke toko', { exact: true }).fill('40');
    await page
      .getByLabel('Sudah berapa lama stok kosong (jika ada)')
      .fill('Cica Daily kosong 2 hari');
    await page
      .getByLabel('Aktivitas kompetitor (LRP, Bioderma, Cetaphil, dll): promo, GWP, dll')
      .fill('LRP gratis tester');
    await page.getByRole('button', { name: 'Simpan data traffic' }).click();
    await expect(page.getByText('Data traffic tersimpan.')).toBeVisible();

    // the Manager reads both notes on the dashboard
    await context.clearCookies();
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/traffic');
    const row = page.getByRole('row').filter({ hasText: 'e2e-ba-shift' }).first();
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: /Versi 1/ }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toContainText('Lama stok kosong');
    await expect(sheet).toContainText('Cica Daily kosong 2 hari');
    await expect(sheet).toContainText('Aktivitas kompetitor');
    await expect(sheet).toContainText('LRP gratis tester');
  });

  test('the shift shows on the work day list of the dashboard', async ({ page }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/penjualan');
    await page.getByRole('tab', { name: 'Hari kerja' }).click();
    await expect(page.getByRole('columnheader', { name: /Shift/ }).first()).toBeVisible();
  });
});

test.describe('activity feed', () => {
  test('shows what was recorded, newest first, and filters by kind', async ({ page }, info) => {
    await startAs(page, info, 'spv');
    await page.goto('/dasbor/aktivitas');
    await expect(page.getByRole('heading', { level: 1, name: 'Aktivitas' })).toBeVisible();
    await expect(page.getByRole('listitem').first()).toBeVisible();
    await pickOption(page, page.getByLabel('Jenis catatan'), 'Penjualan');
    await expect(page.getByText('mencatat').first()).toBeVisible();
    await expect(page.getByText('mengisi scorecard')).toHaveCount(0);
  });
});

test.describe('Superadmin', () => {
  test('the system pages open for the Superadmin and not for a Manager', async ({ page }, info) => {
    await startAs(page, info, 'superadmin');
    await page.goto('/dasbor/sistem');
    await expect(page.getByRole('heading', { level: 1, name: 'Sistem' })).toBeVisible();
    await expect(page.getByText('PostgreSQL')).toBeVisible();
    // push is not a silent failure: the page says whether it can work (R10)
    await expect(page.getByRole('heading', { name: 'Notifikasi push' })).toBeVisible();
    await expect(page.getByText('Notifikasi push: aktif.')).toBeVisible();
    await page.getByRole('tab', { name: 'Sesi masuk' }).click();
    await expect(page.getByText('Sesi ini')).toBeVisible();
    await page.getByRole('tab', { name: 'Keamanan masuk' }).click();
    await expect(page.getByRole('heading', { name: 'Akun yang terkunci' })).toBeVisible();
    await page.getByRole('tab', { name: 'Basis data' }).click();
    await expect(page.getByRole('heading', { name: 'Data uji (dummy)' })).toBeVisible();
    // everything a Manager has, too
    await page.goto('/dasbor/audit');
    await expect(page.getByRole('heading', { level: 1, name: 'Log audit' })).toBeVisible();

    await page.context().clearCookies();
    await startAs(page, info, 'manager');
    const forbidden = await page.goto('/dasbor/sistem');
    expect(forbidden?.status()).toBe(403);
    const api = await page.request.get('/api/v1/system/info');
    expect(api.status()).toBe(403);
  });

  test('a Manager does not see the Superadmin account, the Superadmin sets any password', async ({
    page,
    browser,
  }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/pengguna');
    await expect(page.getByRole('heading', { level: 1, name: 'Pengguna' })).toBeVisible();
    await expect(page.getByText('Uji e2e-super')).toHaveCount(0);

    await page.context().clearCookies();
    await startAs(page, info, 'superadmin');
    await page.goto('/dasbor/pengguna');
    await page.getByLabel('Cari nama atau pengguna').fill('handover');
    const row = page
      .getByRole('row')
      .filter({ hasText: accountFor(info, 'baHandover') })
      .first();
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: /Aksi lain untuk/ }).click();
    await page.getByRole('menuitem', { name: 'Atur kata sandi' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Kata sandi baru').fill('Kunci-Hijau-Baru-77');
    await dialog.getByRole('button', { name: 'Simpan kata sandi' }).click();
    await expect(page.getByText(/Kata sandi diatur/).first()).toBeVisible();

    // the DA signs in with it, and has to choose their own at once
    const other = await browser.newContext({ baseURL: info.project.use.baseURL as string });
    const second = await other.newPage();
    await loginViaForm(second, accountFor(info, 'baHandover'), 'Kunci-Hijau-Baru-77');
    await expect(second).toHaveURL(/ganti-sandi/);
    await other.close();
  });
});

test.describe('the look of the GSM round', () => {
  test('the wordmark is #17a57f on both themes', async ({ page }) => {
    for (const scheme of ['light', 'dark'] as const) {
      await setScheme(page, scheme);
      await page.goto('/login');
      const colour = await page
        .locator('[data-brand-lockup] .font-display')
        .first()
        .evaluate((el) => getComputedStyle(el).color);
      expect(colour, scheme).toBe(LOGO_GREEN);
    }
  });

  test('the scrollbar is green, scrolling is smooth, and a first visit is light', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/login');
    const style = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      return {
        behavior: root.scrollBehavior,
        scrollbar: root.scrollbarColor,
        theme: document.documentElement.dataset.theme,
        scheme: (document.querySelector('meta[name="color-scheme"]') as HTMLMetaElement)?.content,
      };
    });
    expect(style.behavior).toBe('smooth');
    expect(style.scrollbar).toContain(LOGO_GREEN);
    expect(style.theme).toBe('light');
    // "only light" also tells a browser that darkens pages by itself to leave this one alone (D146)
    expect(style.scheme).toBe('only light');
  });

  test('the sidebar shows the time, the day and the date beside the name', async ({
    page,
  }, info) => {
    test.skip(info.project.name === 'mobile', 'the sidebar is for the laptop layout');
    await startAs(page, info, 'manager');
    await page.goto('/dasbor');
    const clock = page.locator('aside time');
    await expect(clock).toBeVisible();
    await expect(clock).toHaveText(/^\d{2}\.\d{2}$/);
    await expect(page.locator('aside')).toContainText(
      /(Senin|Selasa|Rabu|Kamis|Jumat|Sabtu|Minggu), \d{1,2} \w+ \d{4}/,
    );
  });

  test('opening the row menu of a table does not move the rows', async ({ page }, info) => {
    await startAs(page, info, 'manager');
    await page.goto('/dasbor/pengguna');
    const rows = page.getByRole('row');
    await expect(rows.nth(3)).toBeVisible();
    await page.evaluate(() => {
      (window as unknown as { __shift: number }).__shift = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as unknown as { value: number; hadRecentInput: boolean };
          if (!shift.hadRecentInput)
            (window as unknown as { __shift: number }).__shift += shift.value;
        }
      }).observe({ type: 'layout-shift', buffered: false });
    });
    const boxes = async () =>
      Promise.all(
        [1, 2, 3].map(async (n) => {
          const box = await rows.nth(n).boundingBox();
          return box ? [Math.round(box.x), Math.round(box.y), Math.round(box.width)] : null;
        }),
      );
    // on a phone the action column is off screen: bring the button into view first (that scroll
    // is the person's own), then compare the rows before and after the menu opens
    const button = rows.nth(2).getByRole('button', { name: /Aksi lain untuk/ });
    await button.scrollIntoViewIfNeeded();
    const before = await boxes();
    await button.click();
    await expect(page.getByRole('menu')).toBeVisible();
    await page.waitForTimeout(500);
    const during = await boxes();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    const after = await boxes();
    expect(during).toEqual(before);
    expect(after).toEqual(before);
    const shifted = await page.evaluate(() => (window as unknown as { __shift: number }).__shift);
    expect(shifted).toBeLessThan(0.01);
  });

  test('a page that fails offers the WhatsApp link to the administrator', async ({
    page,
    problems,
  }, info) => {
    await startAs(page, info, 'baView');
    await page.goto('/uji-galat');
    const link = page.getByRole('link', { name: /Hubungi administrator sistem/ });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', /^https:\/\/wa\.me\/6285708429518/);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', /noopener/);
    problems.length = 0;
  });
});
