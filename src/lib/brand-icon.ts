import { BRAND } from '@/lib/brand';

/**
 * The Tractivity app icon as SVG text: the Regenesis bird (cut out of the company logo by
 * `pnpm icons:generate`, scripts/gen-icons.ts) in white on a soft green tile. The logo files are
 * public/icons/logo-white.png and logo-green.png. One source feeds every icon size, so a redesign
 * is a change here. The colors are fixed on purpose: an installed icon cannot follow the theme.
 */
export type IconOptions = {
  /** The white bird as a data URI (PNG) and its pixel size. */
  mark: { href: string; width: number; height: number };
  /** Full bleed square with the mark inside the central safe zone, for maskable icons. */
  maskable?: boolean;
};

const TILE_TOP = '#33c4a0';
const TILE_BOTTOM = BRAND.primary;

export function iconSvg({ mark, maskable = false }: IconOptions): string {
  // The mark is drawn on a 512 grid. A maskable icon is cropped by the system to a circle or a
  // squircle, so the mark sits inside the middle 60 percent.
  const box = maskable ? 0.58 : 0.68;
  const scale = (512 * box) / Math.max(mark.width, mark.height);
  const w = mark.width * scale;
  const h = mark.height * scale;
  const radius = maskable ? 0 : 118;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" role="img" aria-label="${BRAND.name}">
  <title>${BRAND.name}</title>
  <defs>
    <linearGradient id="tile" x1="0.15" y1="0" x2="0.85" y2="1">
      <stop offset="0" stop-color="${TILE_TOP}"/>
      <stop offset="1" stop-color="${TILE_BOTTOM}"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${radius}" fill="url(#tile)"/>
  <rect x="10" y="10" width="492" height="492" rx="${Math.max(radius - 10, 0)}" fill="none" stroke="#FFFFFF" stroke-opacity="0.28" stroke-width="6"/>
  <image href="${mark.href}" x="${(512 - w) / 2}" y="${(512 - h) / 2}" width="${w}" height="${h}"/>
</svg>
`;
}
