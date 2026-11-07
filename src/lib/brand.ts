/**
 * Brand values that must be literal outside CSS: the web manifest, the browser theme color and the
 * generated icons. The colors mirror src/styles/tokens.css, and tests/unit/brand.test.ts fails if
 * the two drift apart. The product name lives here once and everything user facing reads it (D95).
 */
export const BRAND = {
  /** The name users see, written exactly like this on every page. */
  name: 'Tractivity',
  /** The line under the name. */
  subtitle: 'Regenesis Retail Productivity Tracker',
  /** The company green. */
  primary: '#17a57f',
  /** Text on the green: white would only reach 3.1:1, this deep green reaches AA. */
  primaryForeground: '#04231b',
  backgroundLight: '#e6f2ee',
  backgroundDark: '#0e1815',
} as const;
