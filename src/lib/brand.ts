/**
 * Brand colors that must be literal values outside CSS: the web manifest, the browser theme
 * color and generated icons. They mirror src/styles/tokens.css, and
 * tests/unit/brand.test.ts fails if the two drift apart.
 */
export const BRAND = {
  primary: '#3b5bcc',
  primaryForeground: '#ffffff',
  backgroundLight: '#e9eef8',
  backgroundDark: '#151b2e',
} as const;
