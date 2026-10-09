/**
 * Brand colors that must be literal values outside CSS: the web manifest, the browser theme
 * color and generated icons. They mirror src/styles/tokens.css, and
 * tests/unit/brand.test.ts fails if the two drift apart.
 */
export const BRAND = {
  primary: '#0a6a87',
  primaryForeground: '#ffffff',
  backgroundLight: '#fbf9f5',
  backgroundDark: '#0e181d',
} as const;
