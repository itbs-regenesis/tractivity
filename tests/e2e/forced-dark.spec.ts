import { inflateSync } from 'node:zlib';
import { chromium, expect, test } from '@playwright/test';
import { ORIGIN } from './env';

// A browser or tablet can darken every web page by itself (Chrome "Auto Dark Mode for Web
// Contents", Edge, Opera, Samsung Internet). The app draws its own light and dark themes, so it
// must tell the browser to leave it alone (D146): the light theme stays light, and the dark theme
// is not darkened a second time. This test starts Chromium with the same forced dark switch.

/** The colour of the pixel at (x, y) of a PNG screenshot, as [r, g, b]. */
function pixelOf(png: Buffer, x: number, y: number): [number, number, number] {
  const width = png.readUInt32BE(16);
  const colourType = png[25];
  const bytes = colourType === 6 ? 4 : 3;
  let offset = 8;
  const chunks: Buffer[] = [];
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.toString('ascii', offset + 4, offset + 8);
    if (type === 'IDAT') chunks.push(png.subarray(offset + 8, offset + 8 + length));
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(chunks));
  const stride = width * bytes + 1;
  // only the first row is read, and a screenshot's first row is filter 0 or 1 (sub)
  const row = raw.subarray(y * stride, (y + 1) * stride);
  if (y !== 0) throw new Error('only the first row is supported');
  const filter = row[0];
  const px = new Array<number>(bytes * (x + 1)).fill(0);
  for (let i = 0; i < px.length; i++) {
    const value = row[1 + i] ?? 0;
    px[i] = filter === 1 && i >= bytes ? (value + (px[i - bytes] ?? 0)) & 0xff : value;
  }
  return [px[x * bytes] ?? 0, px[x * bytes + 1] ?? 0, px[x * bytes + 2] ?? 0];
}

const luminance = ([r, g, b]: [number, number, number]) => (r + g + b) / 3;

test.describe('a browser that darkens web pages by itself', () => {
  for (const theme of ['light', 'dark'] as const) {
    test(`the ${theme} theme looks the same as without the forced dark mode`, async ({
      page: _page,
    }, info) => {
      test.skip(info.project.name !== 'desktop', 'one browser is enough');
      const draw = async (args: string[]) => {
        const browser = await chromium.launch({ args });
        try {
          const context = await browser.newContext({
            baseURL: ORIGIN,
            colorScheme: 'dark', // the device prefers dark, as a person who set the browser to dark does
            viewport: { width: 800, height: 600 },
          });
          await context.addCookies([
            { name: 'tractivity_theme', value: theme, url: ORIGIN },
            { name: 'theme', value: theme, url: ORIGIN },
          ]);
          const page = await context.newPage();
          await page.goto('/login');
          await page.evaluate((t) => {
            document.documentElement.dataset.theme = t;
          }, theme);
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
          const meta = await page.locator('meta[name="color-scheme"]').getAttribute('content');
          const shot = await page.screenshot({ clip: { x: 2, y: 2, width: 2, height: 1 } });
          return { colour: pixelOf(shot, 0, 0), meta };
        } finally {
          await browser.close();
        }
      };
      const plain = await draw([]);
      const forced = await draw(['--blink-settings=forceDarkModeEnabled=true']);
      info.annotations.push({
        type: 'colours',
        description: `plain ${plain.colour.join(',')} forced ${forced.colour.join(',')} meta ${forced.meta}`,
      });
      // allow a rounding difference, never a flip between light and dark
      expect(Math.abs(luminance(forced.colour) - luminance(plain.colour))).toBeLessThan(12);
    });
  }
});
