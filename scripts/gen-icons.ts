// Makes every icon file from the one SVG source in src/lib/brand-icon.ts: the favicon (SVG, PNG and
// ICO), the 192 and 512 icons, the maskable 512 icon and the Apple touch icon. Rendering uses the
// Chromium that Playwright already installed for the tests, so no image package is needed.
//   pnpm icons:generate
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { iconSvg } from '../src/lib/brand-icon';

const OUT = 'public/icons';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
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
  const any = iconSvg();
  const maskable = iconSvg({ maskable: true });
  writeFileSync(`${OUT}/icon.svg`, any);
  writeFileSync(`${OUT}/192.png`, await png(any, 192));
  writeFileSync(`${OUT}/512.png`, await png(any, 512));
  writeFileSync(`${OUT}/maskable-512.png`, await png(maskable, 512));
  writeFileSync(`${OUT}/apple-touch.png`, await png(maskable, 180));
  writeFileSync(`${OUT}/favicon-32.png`, await png(any, 32));
  writeFileSync('public/favicon.ico', ico(await png(any, 32), 32));
  process.stdout.write(`icons: written to ${OUT} and public/favicon.ico\n`);
} finally {
  await browser.close();
}
