import type { Page } from '@playwright/test';
import { ensureDayOpen, startAs } from './auth-helpers';
import { expect, test } from './fixtures';

// Revision 6: responsiveness for every role on phone, small tablet, tablet, laptop and desktop.
// fit.spec.ts covers whole pages; this file covers what opens on top of a page (dialogs and
// forms) and the size of what a finger has to hit.

const SIZES = [
  { name: 'phone 320x568', width: 320, height: 568 },
  { name: 'phone 390x844', width: 390, height: 844 },
  { name: 'small tablet 600x960', width: 600, height: 960 },
  { name: 'tablet 768x1024', width: 768, height: 1024 },
  { name: 'laptop 1366x768', width: 1366, height: 768 },
  { name: 'desktop 1920x1080', width: 1920, height: 1080 },
];

/** A dialog must sit inside the screen and must not make the page scroll sideways. */
async function expectDialogFits(page: Page, where: string) {
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const view = page.viewportSize();
  const box = await dialog.boundingBox();
  expect(box, where).not.toBeNull();
  if (!box || !view) return;
  expect(box.x, `${where}: left edge`).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width, `${where}: right edge`).toBeLessThanOrEqual(view.width + 1);
  expect(box.y, `${where}: top edge`).toBeGreaterThanOrEqual(-1);
  expect(box.y + box.height, `${where}: bottom edge`).toBeLessThanOrEqual(view.height + 1);
  const sideways = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(sideways, `${where}: page scrolls sideways`).toBeLessThanOrEqual(1);
  // the buttons at the bottom of the form can always be reached, by scrolling inside the dialog
  const save = dialog.getByRole('button', { name: /Simpan/ }).first();
  await save.scrollIntoViewIfNeeded();
  await expect(save).toBeVisible();
}

test.describe('dialogs fit every screen', () => {
  for (const size of SIZES) {
    test(`record movement and question dialogs at ${size.name}`, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop', 'sizes are set by the test');
      test.setTimeout(120_000);
      await page.setViewportSize({ width: size.width, height: size.height });
      await startAs(page, info, 'manager');

      await page.goto('/dasbor/stok-realtime');
      await page.getByRole('button', { name: 'Catat pengiriman atau pemindahan' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Pemindahan antar toko' }).click();
      await expectDialogFits(page, `movement at ${size.name}`);
      await page.keyboard.press('Escape');

      await page.goto('/dasbor/scorecard/template');
      await page.getByRole('button', { name: 'Tambah pertanyaan' }).click();
      await expectDialogFits(page, `question at ${size.name}`);
    });
  }
});

/** Visible controls smaller than a fingertip, outside tables and fixed bars. */
function smallTargets(page: Page, minimum: number): Promise<string[]> {
  return page.evaluate((min) => {
    const found: string[] = [];
    for (const el of document.querySelectorAll(
      'main button, main a[href], main input:not([type="hidden"]), main [role="tab"], main [role="radio"]',
    )) {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (box.width <= 1 || box.height <= 1 || style.visibility === 'hidden') continue;
      if (el.closest('[aria-hidden="true"], .sr-only, table')) continue;
      // links inside a sentence are text, not buttons
      if (el.tagName === 'A' && style.display === 'inline') continue;
      if (el.matches('input[type="checkbox"], input[type="radio"]')) continue;
      if (box.height < min - 0.5) {
        found.push(
          `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '')
            .trim()
            .slice(0, 28)}" ${Math.round(box.height)}px`,
        );
      }
    }
    return [...new Set(found)];
  }, minimum);
}

test.describe('touch targets', () => {
  for (const [account, paths, minimum] of [
    ['baView', ['/ba', '/ba/jual', '/ba/traffic', '/ba/performa', '/ba/riwayat'], 48],
    ['manager', ['/dasbor', '/dasbor/wawasan', '/dasbor/kunjungan', '/dasbor/stok-realtime'], 44],
    ['spv', ['/dasbor', '/dasbor/wawasan', '/dasbor/scorecard'], 44],
    ['superadmin', ['/dasbor/sistem'], 44],
  ] as const) {
    test(`${account} controls are at least ${minimum}px tall on a phone`, async ({
      page,
    }, info) => {
      test.skip(info.project.name !== 'desktop', 'sizes are set by the test');
      test.setTimeout(120_000);
      await page.setViewportSize({ width: 390, height: 844 });
      await startAs(page, info, account);
      if (account === 'baView') await ensureDayOpen(page.request);
      const found: string[] = [];
      for (const path of paths) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
        for (const small of await smallTargets(page, minimum)) found.push(`${path}: ${small}`);
      }
      expect(found).toEqual([]);
    });
  }
});
