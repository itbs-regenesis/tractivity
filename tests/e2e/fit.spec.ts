import type { Page } from '@playwright/test';
import { ensureDayOpen, startAs } from './auth-helpers';
import { expect, test } from './fixtures';
import { setScheme } from './ui-helpers';

// Two safety nets for the layout, run on every page at several screen sizes:
//  1. the sticky budget: what stays on screen while scrolling (bars, filter row) may cover at most
//     28 percent of the height of a portrait phone;
//  2. the collision detector: no two controls overlap, no text spills out of or is cut off by its
//     box, and the page never scrolls sideways.

const PHONES = [
  { name: '320x568', width: 320, height: 568 },
  { name: '360x740', width: 360, height: 740 },
  { name: '390x844', width: 390, height: 844 },
  { name: '412x915', width: 412, height: 915 },
];
const OTHERS = [
  { name: 'small tablet 600x960', width: 600, height: 960 },
  { name: 'tablet portrait 768x1024', width: 768, height: 1024 },
  { name: 'tablet portrait 800x1280', width: 800, height: 1280 },
  { name: 'tablet landscape 1024x768', width: 1024, height: 768 },
  { name: 'tablet landscape 1280x800', width: 1280, height: 800 },
  { name: 'laptop 1366x768', width: 1366, height: 768 },
  { name: 'laptop 1440x900', width: 1440, height: 900 },
  { name: 'desktop 1920x1080', width: 1920, height: 1080 },
];

type Entry = {
  path: string;
  account: 'baView' | 'baCount' | 'manager' | 'spv' | 'superadmin';
  day?: boolean;
};
const BA_PAGES: Entry[] = [
  { path: '/ba', account: 'baView', day: true },
  { path: '/ba/jual', account: 'baView', day: true },
  { path: '/ba/traffic', account: 'baView', day: true },
  { path: '/ba/performa', account: 'baView', day: true },
  { path: '/ba/riwayat', account: 'baView', day: true },
  { path: '/ba/kalender', account: 'baView', day: true },
  { path: '/ba/akun', account: 'baView', day: true },
  { path: '/ba/bantuan', account: 'baView', day: true },
];
const DASH_PAGES: Entry[] = [
  '/dasbor',
  '/dasbor/capaian',
  '/dasbor/penjualan',
  '/dasbor/traffic',
  '/dasbor/stok-toko',
  '/dasbor/stok-toko/cek',
  '/dasbor/stok-realtime',
  '/dasbor/scorecard',
  '/dasbor/scorecard/baru',
  '/dasbor/scorecard/template',
  '/dasbor/klasifikasi',
  '/dasbor/klasifikasi-manual',
  '/dasbor/aktivitas',
  '/dasbor/kalender',
  '/dasbor/kunjungan',
  '/dasbor/wawasan',
  '/dasbor/ekspor',
  '/dasbor/perhatian',
  '/dasbor/verifikasi',
  '/dasbor/kpi',
  '/dasbor/hari-libur',
  '/dasbor/master',
  '/dasbor/pengguna',
  '/dasbor/pengaturan',
  '/dasbor/audit',
  '/dasbor/akun',
  '/dasbor/bantuan',
].map((path) => ({ path, account: 'manager' as const }));

async function open(
  page: Page,
  entry: Entry,
  info: Parameters<typeof startAs>[1],
  scheme: 'light' | 'dark' = 'light',
) {
  await page.context().clearCookies();
  await startAs(page, info, entry.account);
  await setScheme(page, scheme);
  if (entry.day) await ensureDayOpen(page.request);
  await page.goto(entry.path);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await page.waitForTimeout(350);
}

/** Height of everything that is pinned to the screen right now (fixed, or sticky and stuck). */
function pinnedHeight(page: Page): Promise<{ total: number; parts: string[] }> {
  return page.evaluate(() => {
    const parts: string[] = [];
    let total = 0;
    for (const el of document.querySelectorAll('body *')) {
      const style = getComputedStyle(el);
      if (style.position !== 'fixed' && style.position !== 'sticky') continue;
      const box = el.getBoundingClientRect();
      if (box.height <= 1 || box.width <= 1) continue;
      if (box.bottom <= 0 || box.top >= window.innerHeight) continue;
      if (style.pointerEvents === 'none' && el.children.length === 0) continue;
      if (el.closest('[role="dialog"], [aria-label="Pemberitahuan"]')) continue;
      // the small round back-to-top button sits in a corner; it is not a bar across the screen
      if (el.closest('[data-scroll-top]')) continue;
      if (style.position === 'sticky') {
        const stuckAt = Number.parseFloat(style.top) || 0;
        if (window.scrollY === 0 || Math.abs(box.top - stuckAt) > 1.5) continue; // not stuck
      }
      total += box.height;
      parts.push(`${el.tagName.toLowerCase()} ${Math.round(box.height)}`);
    }
    return { total, parts };
  });
}

test.describe('sticky budget on a portrait phone', () => {
  for (const phone of PHONES) {
    test(`pinned elements cover at most 28 percent at ${phone.name}`, async ({ page }, info) => {
      test.skip(info.project.name !== 'desktop', 'sizes are set by the test');
      test.setTimeout(180_000);
      await page.setViewportSize({ width: phone.width, height: phone.height });
      const pages: Entry[] = [
        ...BA_PAGES,
        { path: '/ba/mulai', account: 'baCount' },
        ...DASH_PAGES.slice(0, 5),
      ];
      for (const entry of pages) {
        await open(page, entry, info);
        if (entry.path === '/ba/mulai') {
          await page.getByRole('radio').first().check();
          await page.getByRole('radio', { name: /Pagi/ }).check();
          await page.getByRole('button', { name: 'Hitung stok awal' }).click();
          await expect(page.getByRole('button', { name: 'Isi sisanya 0' })).toBeVisible();
        }
        const limit = phone.height * 0.28;
        const check = async (when: string) => {
          const { total, parts } = await pinnedHeight(page);
          expect(
            total,
            `${entry.path} at ${phone.name}, ${when}: ${parts.join(', ')} = ${total}px of ${phone.height}px`,
          ).toBeLessThanOrEqual(limit);
        };
        await check('at rest');
        const scrollable = await page.evaluate(
          () => document.documentElement.scrollHeight > window.innerHeight + 200,
        );
        if (scrollable) {
          await page.evaluate(() => window.scrollTo(0, 700));
          await page.waitForTimeout(450);
          await check('scrolled down');
          // a little up again brings the top bar back while the filter row is stuck: the worst case
          await page.evaluate(() => window.scrollBy(0, -140));
          await page.waitForTimeout(450);
          await check('scrolled a little up');
        }
      }
    });
  }
});

/** Everything the eye would call broken: controls on top of each other, text cut or spilling. */
function findCollisions(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const label = (el: Element) =>
      `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 30)}"`;
    const pinned = (el: Element) => {
      for (
        let node: Element | null = el;
        node && node !== document.body;
        node = node.parentElement
      ) {
        const position = getComputedStyle(node).position;
        if (position === 'fixed' || position === 'sticky') return true;
      }
      return false;
    };
    const inScroller = (el: Element) => {
      for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
        const overflow = getComputedStyle(node).overflowX;
        if (overflow === 'auto' || overflow === 'scroll') return true;
      }
      return false;
    };
    const visible = (el: Element) => {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        box.width > 1 && box.height > 1 && style.visibility !== 'hidden' && style.display !== 'none'
      );
    };

    // 1. controls on top of each other
    const controls = [
      ...document.querySelectorAll(
        'button, a[href], input, select, textarea, summary, [role="button"], [role="tab"]',
      ),
    ].filter(
      (el) =>
        visible(el) &&
        !pinned(el) &&
        !el.closest('[aria-hidden="true"]') &&
        !inScroller(el) &&
        // the menu inside a closed details element is not on screen
        !(el.closest('details:not([open])') && !el.closest('summary')),
    );
    for (let i = 0; i < controls.length; i++) {
      const a = controls[i] as Element;
      const boxA = a.getBoundingClientRect();
      for (let j = i + 1; j < controls.length; j++) {
        const b = controls[j] as Element;
        if (a.contains(b) || b.contains(a)) continue;
        const boxB = b.getBoundingClientRect();
        // one control sitting completely inside another is a design (a show password button
        // inside its field); a partial overlap is a collision
        const inside = (inner: DOMRect, outer: DOMRect) =>
          inner.left >= outer.left - 1 &&
          inner.right <= outer.right + 1 &&
          inner.top >= outer.top - 1 &&
          inner.bottom <= outer.bottom + 1;
        if (inside(boxA, boxB) || inside(boxB, boxA)) continue;
        const width = Math.min(boxA.right, boxB.right) - Math.max(boxA.left, boxB.left);
        const height = Math.min(boxA.bottom, boxB.bottom) - Math.max(boxA.top, boxB.top);
        if (width > 3 && height > 3) problems.push(`controls overlap: ${label(a)} and ${label(b)}`);
      }
    }

    // 1b. text that sits under a control (a title that a button has landed on)
    const isControl = 'button, a[href], summary, select, [role="button"], [role="tab"]';
    const leaves = [
      ...document.querySelectorAll('h1, h2, h3, p, legend, th, td, li, dt, dd, span, div, label'),
    ].filter(
      (el) =>
        el.children.length === 0 &&
        (el.textContent ?? '').trim() !== '' &&
        visible(el) &&
        !pinned(el) &&
        !inScroller(el) &&
        !el.closest('[aria-hidden="true"], .sr-only') &&
        !el.closest(isControl) &&
        !(el.closest('details:not([open])') && !el.closest('summary')),
    );
    for (const leaf of leaves) {
      const range = document.createRange();
      range.selectNodeContents(leaf);
      const clip = getComputedStyle(leaf);
      const clipped = clip.overflowX === 'hidden' || clip.overflowX === 'clip';
      // a box that clips its text (an ellipsis) shows only what is inside the box
      const text = clipped ? leaf.getBoundingClientRect() : range.getBoundingClientRect();
      for (const control of controls) {
        if (control.contains(leaf) || leaf.contains(control)) continue;
        const box = control.getBoundingClientRect();
        const width = Math.min(text.right, box.right) - Math.max(text.left, box.left);
        const height = Math.min(text.bottom, box.bottom) - Math.max(text.top, box.top);
        if (width > 3 && height > 3)
          problems.push(`text under a control: ${label(leaf)} and ${label(control)}`);
      }
    }

    // 2. text that spills out of its box, or is cut off without an ellipsis
    for (const el of document.querySelectorAll(
      'h1, h2, h3, p, label, legend, th, td, li, dt, dd, span, a, button',
    )) {
      if (!visible(el) || inScroller(el) || el.closest('[aria-hidden="true"], .sr-only')) continue;
      if (el.children.length > 0 && el.tagName !== 'BUTTON' && el.tagName !== 'A') continue;
      const style = getComputedStyle(el);
      if (style.display === 'inline') continue;
      const spills = el.scrollWidth > el.clientWidth + 1;
      if (!spills || el.clientWidth === 0) continue;
      const clipped = style.overflowX === 'hidden' || style.overflowX === 'clip';
      if (clipped && style.textOverflow === 'ellipsis') continue;
      if ((el.textContent ?? '').trim() === '') continue;
      problems.push(
        `text ${clipped ? 'is cut off' : 'spills out'}: ${label(el)} (${el.scrollWidth} > ${el.clientWidth})`,
      );
    }

    // 3. sideways scrolling of the page
    if (document.documentElement.scrollWidth > window.innerWidth + 1) {
      problems.push(
        `page scrolls sideways (${document.documentElement.scrollWidth} > ${window.innerWidth})`,
      );
    }
    return [...new Set(problems)];
  });
}

test.describe('collision detector', () => {
  for (const scheme of ['light', 'dark'] as const) {
    for (const size of [...PHONES, ...OTHERS]) {
      test(`no overlapping controls, cut or spilling text at ${size.name}, ${scheme} theme`, async ({
        page,
      }, info) => {
        test.skip(info.project.name !== 'desktop', 'sizes are set by the test');
        test.setTimeout(240_000);
        await setScheme(page, scheme);
        await page.setViewportSize({ width: size.width, height: size.height });
        const found: string[] = [];
        for (const entry of [...BA_PAGES, ...DASH_PAGES]) {
          await open(page, entry, info, scheme);
          for (const problem of await findCollisions(page)) {
            found.push(`${entry.path}: ${problem}`);
          }
        }
        expect(found, `layout problems at ${size.name} (${scheme})`).toEqual([]);
      });
    }
  }
});

// Revision 6: the same detector for the supervisor and the Superadmin, whose pages differ.
const SPV_PAGES: Entry[] = [
  '/dasbor',
  '/dasbor/capaian',
  '/dasbor/penjualan',
  '/dasbor/traffic',
  '/dasbor/stok-toko',
  '/dasbor/stok-realtime',
  '/dasbor/scorecard',
  '/dasbor/kunjungan',
  '/dasbor/wawasan',
  '/dasbor/pengguna',
  '/dasbor/akun',
  '/dasbor/bantuan',
].map((path) => ({ path, account: 'spv' as const }));
const SUPERADMIN_PAGES: Entry[] = ['/dasbor/sistem', '/dasbor/wawasan', '/dasbor/pengguna'].map(
  (path) => ({ path, account: 'superadmin' as const }),
);

test.describe('collision detector for the supervisor and the Superadmin', () => {
  for (const size of [...PHONES, ...OTHERS]) {
    test(`no overlapping controls, cut or spilling text at ${size.name}`, async ({
      page,
    }, info) => {
      test.skip(info.project.name !== 'desktop', 'sizes are set by the test');
      test.setTimeout(240_000);
      await page.setViewportSize({ width: size.width, height: size.height });
      const found: string[] = [];
      for (const entry of [...SPV_PAGES, ...SUPERADMIN_PAGES]) {
        await open(page, entry, info);
        for (const problem of await findCollisions(page)) {
          found.push(`${entry.account} ${entry.path}: ${problem}`);
        }
      }
      expect(found, `layout problems at ${size.name}`).toEqual([]);
    });
  }
});
