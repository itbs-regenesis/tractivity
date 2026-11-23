/**
 * The offline shell of the DA app (D155). The documents of these routes are the same for every
 * person (nothing in them says who is signed in: the person is asked from the server by the page
 * after it loads), so the service worker may keep them to open the sale form, the start and close
 * of the day and the rest without a signal. They live in one cache that only this list may fill, and
 * it is emptied when the person signs out. `/ba/akun` (which shows the person) and everything
 * under `/dasbor` are never kept.
 */
export const SHELL_CACHE = 'tractivity-ba-shell';

/** The DA routes that are opened offline. Exact paths: a query string is ignored. */
export const SHELL_ROUTES: readonly string[] = [
  '/ba',
  '/ba/mulai',
  '/ba/jual',
  '/ba/traffic',
  '/ba/selesai',
  '/ba/riwayat',
];

/** Sent by the page when it fetches a route only to let the service worker keep it. */
export const SHELL_HEADER = 'x-tractivity-shell';

export const isShellPath = (pathname: string): boolean => SHELL_ROUTES.includes(pathname);

/**
 * Whether a response may enter the shell cache: a plain 200 for the very path asked for. A
 * redirect (the sign in page answering for a signed out person) must never be stored under the
 * address of a DA page.
 */
export function mayKeepInShell(
  requested: string,
  response: { status: number; redirected: boolean; url: string; type?: string },
): boolean {
  if (response.status !== 200 || response.redirected) return false;
  if (response.type === 'opaque' || response.type === 'opaqueredirect') return false;
  try {
    const asked = new URL(requested, 'http://shell.invalid');
    const got = new URL(response.url || requested, 'http://shell.invalid');
    return isShellPath(asked.pathname) && got.pathname === asked.pathname;
  } catch {
    return false;
  }
}

/** Empties the shell cache (sign out). Safe where the Cache API does not exist. */
export async function clearShell(): Promise<void> {
  try {
    if (typeof caches !== 'undefined') await caches.delete(SHELL_CACHE);
  } catch {
    // nothing to clear
  }
}
