import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The fonts are part of the product (D106): three self hosted files, no CDN. This keeps the setup
// honest: every file the CSS names exists and is a real woff2, the weight of the fonts stays small
// (they are downloaded on the first visit of a tablet), the figures face is only the ten digits,
// and the layout preloads every face it needs so the text does not wait for them.

const css = readFileSync('src/styles/fonts.css', 'utf8');
const layout = readFileSync('src/app/layout.tsx', 'utf8');
const licenses = readFileSync('public/fonts/LICENSES.txt', 'utf8');
const files = [...css.matchAll(/url\("\/fonts\/([^"]+)"\)/g)].map((m) => m[1] as string);

describe('fonts', () => {
  it('names three font files and all of them exist as woff2', () => {
    expect(files.sort()).toEqual([
      'fredoka-latin-wght.woff2',
      'montserrat-digits-wght.woff2',
      'quicksand-latin-wght.woff2',
    ]);
    for (const file of files) {
      const path = `public/fonts/${file}`;
      expect(existsSync(path), path).toBe(true);
      // every woff2 file starts with the signature "wOF2"
      expect(readFileSync(path).subarray(0, 4).toString('latin1'), path).toBe('wOF2');
    }
  });

  it('keeps the weight small: 40 KB per text face, 12 KB for the digits, 80 KB in all', () => {
    const size = (file: string) => statSync(`public/fonts/${file}`).size;
    expect(size('fredoka-latin-wght.woff2')).toBeLessThan(40_000);
    expect(size('quicksand-latin-wght.woff2')).toBeLessThan(40_000);
    expect(size('montserrat-digits-wght.woff2')).toBeLessThan(12_000);
    expect(files.reduce((sum, file) => sum + size(file), 0)).toBeLessThan(80_000);
  });

  it('draws only the ten digits from the figures face', () => {
    const face = css.match(/font-family: "Tractivity Figures";[\s\S]*?\}/)?.[0] ?? '';
    expect(face).toContain('unicode-range: U+0030-0039');
  });

  it('shows text at once in a fallback and swaps when the font arrives', () => {
    const faces = css.match(/@font-face/g)?.length ?? 0;
    expect(faces).toBe(3);
    expect(css.match(/font-display: swap/g)?.length).toBe(3);
  });

  it('preloads every face, as a font, with the cors mode fonts need', () => {
    for (const file of files) {
      const link = layout.match(new RegExp(`<link[^>]*?href="/fonts/${file}"[^>]*?/>`, 's'))?.[0];
      expect(link, `${file} is preloaded in layout.tsx`).toBeTruthy();
      expect(link).toContain('rel="preload"');
      expect(link).toContain('as="font"');
      expect(link).toContain('crossOrigin="anonymous"');
    }
  });

  it('has a licence entry for each file and no address outside the app', () => {
    for (const file of files) expect(licenses).toContain(file);
    expect(css).not.toMatch(/https?:\/\//);
  });
});
