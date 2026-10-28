'use client';

import { BRAND } from '@/lib/brand';
import { type Theme, themeCookie } from '@/lib/theme';

const CHANGING_CLASS = 'theme-changing';
const CHANGE_MS = 340;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The theme that is really showing, once "system" is resolved. */
function effective(theme: Theme): 'light' | 'dark' {
  if (theme !== 'system') return theme;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/**
 * Keeps the browser bar color in step. The two tags Next renders carry a media query each, which
 * is right while following the system; a forced choice must override both.
 */
export function syncThemeColor(theme: Theme): void {
  const color = effective(theme) === 'dark' ? BRAND.backgroundDark : BRAND.backgroundLight;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    if (!meta.dataset.original) meta.dataset.original = meta.content;
    meta.content = theme === 'system' ? meta.dataset.original : color;
  }
}

function setAttribute(theme: Theme): void {
  const root = document.documentElement;
  if (theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = theme;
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

/** While following the system, the browser bar color follows it live as well. */
export function watchSystemTheme(current: () => Theme): () => void {
  const query = window.matchMedia('(prefers-color-scheme: dark)');
  const onChange = () => {
    if (current() === 'system') syncThemeColor('system');
  };
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}
