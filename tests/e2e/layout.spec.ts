import type { Page } from '@playwright/test';
import { ensureDayOpen, startAs } from './auth-helpers';
import { expect, test } from './fixtures';

const SIZES = [
  { name: 'phone 320', width: 320, height: 640 },
  { name: 'tablet portrait', width: 768, height: 1024 },
  { name: 'tablet landscape', width: 1024, height: 768 },
  { name: 'desktop', width: 1366, height: 768 },
];

async function noSidewaysScroll(page: Page, where: string) {
  const [scroll, inner] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    window.innerWidth,
  ]);
  expect(scroll, `${where} is wider than the screen (${scroll} > ${inner})`).toBeLessThanOrEqual(
    inner,
  );
}

for (const size of SIZES) {
  test.describe(`layout at ${size.name}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
    });

    test('DA screens fit the width', async ({ page }, info) => {
      // each DA page now asks the server who is signed in before it shows anything (D155)
      test.setTimeout(60_000);
      await startAs(page, info, 'baView');
      await ensureDayOpen(page.request);
      for (const path of ['/ba', '/ba/jual', '/ba/performa', '/ba/riwayat', '/ba/akun']) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
        await noSidewaysScroll(page, `${path} at ${size.name}`);
      }
    });

    test('dashboard pages fit the width', async ({ page }, info) => {
      test.setTimeout(90_000);
      await startAs(page, info, 'manager');
      for (const path of [
        '/dasbor',
        '/dasbor/capaian',
        '/dasbor/penjualan',
        '/dasbor/perhatian',
        '/dasbor/verifikasi',
        '/dasbor/kpi',
        '/dasbor/pengguna',
        '/dasbor/pengaturan',
      ]) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
        await noSidewaysScroll(page, `${path} at ${size.name}`);
      }
    });
  });
}

test.describe('touch targets', () => {
  test('everything a DA taps is at least 48 px', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'measured on the phone project');
    await startAs(page, info, 'baView');
    await ensureDayOpen(page.request);
    for (const path of ['/ba', '/ba/jual', '/ba/performa', '/ba/riwayat', '/ba/akun']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      const small = await page.evaluate(() => {
        const visible = (el: Element) => {
          const box = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          // the skip link is a 1 px box until it gets keyboard focus
          return box.width > 1 && box.height > 1 && style.visibility !== 'hidden';
        };
        return [
          ...document.querySelectorAll('button, a[href], input, select, textarea, [role="button"]'),
        ]
          .filter(visible)
          .map((el) => {
            const box = el.getBoundingClientRect();
            return {
              what: `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}"`,
              width: Math.round(box.width),
              height: Math.round(box.height),
            };
          })
          .filter((item) => item.height < 47.5 || item.width < 47.5);
      });
      expect(small, `targets smaller than 48 px on ${path}`).toEqual([]);
    }
  });
});
