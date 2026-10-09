'use server';

import { cookies } from 'next/headers';
import { parseTheme, THEME_COOKIE } from '@/lib/theme';

/** Persists the manual theme choice. "system" removes the cookie. Next verifies the Origin. */
export async function setThemeAction(value: string): Promise<void> {
  const theme = parseTheme(value);
  const jar = await cookies();
  if (theme === 'system') {
    jar.delete(THEME_COOKIE);
    return;
  }
  jar.set(THEME_COOKIE, theme, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
  });
}
