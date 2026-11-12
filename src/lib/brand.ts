/**
 * Brand values that must be literal outside CSS: the web manifest, the browser theme color and the
 * generated icons. The colors mirror src/styles/tokens.css, and tests/unit/brand.test.ts fails if
 * the two drift apart. The product name lives here once and everything user facing reads it (D95).
 */
/**
 * Who to reach when the system is down or broken (D132). The link opens WhatsApp with a short
 * greeting already typed; nothing about the person or the page is put in it.
 */
export const ADMIN_CONTACT = {
  whatsappUrl:
    'https://wa.me/6285708429518?text=Halo%20admin%20Tractivity%2C%20saya%20mengalami%20kendala%20saat%20memakai%20aplikasi.',
  display: '+62 857-0842-9518',
} as const;

export const BRAND = {
  /** The name users see, written exactly like this on every page. */
  name: 'Tractivity',
  /** The line under the name. */
  subtitle: 'Regenesis Retail Productivity Tracker',
  /** The company green. */
  primary: '#17a57f',
  /** Text on the green: white would only reach 3.1:1, this deep green reaches AA. */
  primaryForeground: '#04231b',
  backgroundLight: '#e8f1ed',
  backgroundDark: '#0e1815',
} as const;
