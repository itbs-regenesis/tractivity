/** Two themes only. A first visit is always light, whatever the device prefers (D95). */
export const THEMES = ['light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

export const DEFAULT_THEME: Theme = 'light';
export const THEME_COOKIE = 'theme';

/** Unknown or missing values (and the retired "system" value of older cookies) mean light. */
export function parseTheme(value: string | undefined): Theme {
  return THEMES.find((theme) => theme === value) ?? DEFAULT_THEME;
}

/** The other theme: light <-> dark. */
export function nextTheme(current: Theme): Theme {
  return current === 'light' ? 'dark' : 'light';
}

const YEAR_SECONDS = 60 * 60 * 24 * 365;

/**
 * The cookie text that remembers the choice, written by the browser itself so that changing the
 * theme never asks the server to render the page again. The theme is not a secret, so the cookie
 * is readable by script; the server only reads it to avoid a flash of the wrong theme.
 */
export function themeCookie(theme: Theme, secure: boolean): string {
  const flags = `path=/; samesite=lax${secure ? '; secure' : ''}`;
  return `${THEME_COOKIE}=${theme}; ${flags}; max-age=${YEAR_SECONDS}`;
}
