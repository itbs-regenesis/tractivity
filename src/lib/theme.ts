export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_COOKIE = 'theme';

/** Unknown or missing values mean "follow the system". */
export function parseTheme(value: string | undefined): Theme {
  return THEMES.find((theme) => theme === value) ?? 'system';
}

/** Next theme in the cycle system -> light -> dark -> system. */
export function nextTheme(current: Theme): Theme {
  const index = THEMES.indexOf(current);
  return THEMES[(index + 1) % THEMES.length] ?? 'system';
}

const YEAR_SECONDS = 60 * 60 * 24 * 365;

/**
 * The cookie text that remembers the choice, written by the browser itself so that changing the
 * theme never asks the server to render the page again. "system" removes the cookie. The theme is
 * not a secret, so the cookie is readable by script; the server only reads it to avoid a flash.
 */
export function themeCookie(theme: Theme, secure: boolean): string {
  const flags = `path=/; samesite=lax${secure ? '; secure' : ''}`;
  return theme === 'system'
    ? `${THEME_COOKIE}=; ${flags}; max-age=0`
    : `${THEME_COOKIE}=${theme}; ${flags}; max-age=${YEAR_SECONDS}`;
}
