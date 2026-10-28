/**
 * The Retail Tracker mark as SVG text: a soft clay tile with three rising bars and a trend line.
 * It is original artwork (no logo, letter or color of Uriage or Guardian). One source feeds every
 * icon size through `pnpm icons:generate` (scripts/gen-icons.ts), so a redesign is a change here.
 * The colors are fixed on purpose: an installed icon cannot follow the light and dark theme.
 */
export type IconOptions = {
  /** Full bleed square with the mark inside the central safe zone, for maskable icons. */
  maskable?: boolean;
};

const TILE_TOP = '#7C93EE';
const TILE_BOTTOM = '#3F5FD0';
const BAR = '#F5F7FD';
const TREND = '#8FE3D6';

export function iconSvg({ maskable = false }: IconOptions = {}): string {
  // The mark is drawn on a 512 grid. A maskable icon is cropped by the system to a circle or a
  // squircle, so the mark shrinks into the middle 66 percent.
  const scale = maskable ? 0.66 : 0.8;
  const offset = (512 - 512 * scale) / 2;
  const radius = maskable ? 0 : 118;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" role="img" aria-label="Retail Tracker">
  <title>Retail Tracker</title>
  <defs>
    <linearGradient id="tile" x1="0.15" y1="0" x2="0.85" y2="1">
      <stop offset="0" stop-color="${TILE_TOP}"/>
      <stop offset="1" stop-color="${TILE_BOTTOM}"/>
    </linearGradient>
    <linearGradient id="bar" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFFFFF"/>
      <stop offset="1" stop-color="${BAR}"/>
    </linearGradient>
    <filter id="soft" x="-20%" y="-20%" width="140%" height="150%">
      <feDropShadow dx="0" dy="10" stdDeviation="9" flood-color="#1B2A72" flood-opacity="0.35"/>
    </filter>
  </defs>
  <rect width="512" height="512" rx="${radius}" fill="url(#tile)"/>
  <rect x="10" y="10" width="492" height="492" rx="${Math.max(radius - 10, 0)}" fill="none" stroke="#FFFFFF" stroke-opacity="0.28" stroke-width="6"/>
  <g transform="translate(${offset} ${offset}) scale(${scale})">
    <g filter="url(#soft)">
      <rect x="104" y="288" width="82" height="130" rx="30" fill="url(#bar)"/>
      <rect x="215" y="222" width="82" height="196" rx="30" fill="url(#bar)"/>
      <rect x="326" y="150" width="82" height="268" rx="30" fill="url(#bar)"/>
    </g>
    <path d="M112 236 L226 158 L296 190 L396 98" fill="none" stroke="${TREND}" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="396" cy="98" r="22" fill="${TREND}"/>
  </g>
</svg>
`;
}
