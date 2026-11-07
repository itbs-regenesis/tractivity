'use client';

import { BRAND } from '@/lib/brand';
import { type Theme, themeCookie } from '@/lib/theme';

const CHANGING_CLASS = 'theme-changing';
const CHANGE_MS = 340;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Keeps the browser bar color in step with the chosen theme. The viewport tags Next renders carry
 * no media query any more, because the theme is a choice and never follows the device.
 */
export function syncThemeColor(theme: Theme): void {
  const color = theme === 'dark' ? BRAND.backgroundDark : BRAND.backgroundLight;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = color;
  }
}

function setAttribute(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  syncThemeColor(theme);
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => unknown;
};

/**
 * Changes the theme on the page at once, with no round trip to the server. The browser draws one
 * cross fade of the whole page when it can (View Transitions); otherwise a short class makes every
 * color property transition together, so nothing changes piece by piece. With reduced motion the
 * change is immediate.
 */
export function applyTheme(theme: Theme): void {
  // biome-ignore lint/suspicious/noDocumentCookie: a plain cookie write works in every browser the tablets may run
  document.cookie = themeCookie(theme, window.location.protocol === 'https:');
  if (reducedMotion()) {
    setAttribute(theme);
    return;
  }
  const doc = document as ViewTransitionDocument;
  if (doc.startViewTransition) {
    doc.startViewTransition(() => setAttribute(theme));
    return;
  }
  const root = document.documentElement;
  root.classList.add(CHANGING_CLASS);
  setAttribute(theme);
  window.setTimeout(() => root.classList.remove(CHANGING_CLASS), CHANGE_MS);
}
