// Makes every icon file from the company logo: the bird mark is cut out of public/icons/logo-white.png
// and logo-green.png (mark-white.png and mark-green.png), then the favicon (SVG, PNG and ICO), the
// 192 and 512 icons, the maskable 512 icon and the Apple touch icon are drawn from it (the tile is
// in src/lib/brand-icon.ts). Rendering uses the Chromium that Playwright already installed for the
// tests, so no image package is needed.
//   pnpm icons:generate
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { iconSvg } from '../src/lib/brand-icon';

const OUT = 'public/icons';
// On the 356 x 138 logo the bird sits in the top left: its wings reach to x 150 above the word
// REGENESIS, which starts at x 102 and y 71; its tail hangs down on the left of that word.
const BIRD = { x: 0, y: 0, w: 150, h: 118, wordX: 102, wordY: 71 };

const browser = await chromium.launch();

/** Cuts the bird out of a logo file and trims transparent edges; returns PNG bytes and size. */
async function cutBird(file: string): Promise<{ bytes: Buffer; width: number; height: number }> {
  const page = await browser.newPage();
  const source = readFileSync(file).toString('base64');
  await page.setContent('<canvas id="c"></canvas>');
  const result = await page.evaluate(
    async ([src, box]) => {
      const { x, y, w, h, wordX, wordY } = box as {
        x: number;
        y: number;
        w: number;
        h: number;
        wordX: number;
        wordY: number;
      };
      const img = new Image();
      img.src = `data:image/png;base64,${src}`;
      await img.decode();
      const canvas = document.getElementById('c') as HTMLCanvasElement;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
      ctx.drawImage(img, x, y, w, h, 0, 0, w, h);
      const image = ctx.getImageData(0, 0, w, h);
      const data = image.data;
      // wipe the wordmark (and the tail of its letters) so only the bird stays
      for (let py = wordY; py < h; py++) {
        for (let px = wordX; px < w; px++) data[(py * w + px) * 4 + 3] = 0;
      }
      ctx.putImageData(image, 0, 0);
      let [minX, minY, maxX, maxY] = [w, h, 0, 0];
      for (let py = 0; py < h; py++) {
        for (let px = 0; px < w; px++) {
          if ((data[(py * w + px) * 4 + 3] ?? 0) > 20) {
            minX = Math.min(minX, px);
            minY = Math.min(minY, py);
            maxX = Math.max(maxX, px);
            maxY = Math.max(maxY, py);
          }
        }
      }
      const tw = maxX - minX + 1;
      const th = maxY - minY + 1;
      const out = document.createElement('canvas');
      out.width = tw;
      out.height = th;
      (out.getContext('2d') as CanvasRenderingContext2D).drawImage(
        canvas,
        minX,
        minY,
        tw,
        th,
        0,
        0,
        tw,
        th,
      );
      return { url: out.toDataURL('image/png'), width: tw, height: th };
    },
    [source, BIRD] as const,
  );
  await page.close();
  return {
    bytes: Buffer.from(result.url.split(',')[1] ?? '', 'base64'),
    width: result.width,
    height: result.height,
  };
}

async function png(svg: string, size: number): Promise<Buffer> {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
  );
  const bytes = await page.screenshot({ omitBackground: true, type: 'png' });
  await page.close();
  return bytes;
}

/** An ICO file that holds one PNG image (supported by every browser since Vista). */
function ico(image: Buffer, size: number): Buffer {
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(1, 4); // one image
  header.writeUInt8(size, 6); // width
  header.writeUInt8(size, 7); // height
  header.writeUInt16LE(1, 12); // color planes
  header.writeUInt16LE(32, 14); // bits per pixel
  header.writeUInt32LE(image.length, 14 + 4);
  header.writeUInt32LE(22, 18); // offset of the image
  return Buffer.concat([header, image]);
}

try {
  const white = await cutBird(`${OUT}/logo-white.png`);
  const green = await cutBird(`${OUT}/logo-green.png`);
  writeFileSync(`${OUT}/mark-white.png`, white.bytes);
  writeFileSync(`${OUT}/mark-green.png`, green.bytes);
  const mark = {
    href: `data:image/png;base64,${white.bytes.toString('base64')}`,
    width: white.width,
    height: white.height,
  };
  const any = iconSvg({ mark });
  const maskable = iconSvg({ mark, maskable: true });
  writeFileSync(`${OUT}/icon.svg`, any);
  writeFileSync(`${OUT}/192.png`, await png(any, 192));
  writeFileSync(`${OUT}/512.png`, await png(any, 512));
  writeFileSync(`${OUT}/maskable-512.png`, await png(maskable, 512));
  writeFileSync(`${OUT}/apple-touch.png`, await png(maskable, 180));
  writeFileSync(`${OUT}/favicon-32.png`, await png(any, 32));
  writeFileSync('public/favicon.ico', ico(await png(any, 32), 32));
  process.stdout.write(
    `icons: bird ${white.width}x${white.height}, written to ${OUT} and public/favicon.ico\n`,
  );
} finally {
  await browser.close();
}
