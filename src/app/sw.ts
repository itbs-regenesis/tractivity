/// <reference lib="esnext" />
/// <reference lib="webworker" />

import {
  NetworkFirst,
  NetworkOnly,
  type PrecacheEntry,
  Serwist,
  type SerwistGlobalConfig,
  type SerwistPlugin,
} from 'serwist';
import { isShellPath, mayKeepInShell, SHELL_CACHE, SHELL_HEADER } from '@/lib/offline/shell';
import { parsePushData, safeTarget } from '@/lib/push-message';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    // Injected by the build (esbuild define), so it is always present in the shipped worker.
    __SW_MANIFEST: (PrecacheEntry | string)[];
  }
}

declare const self: ServiceWorkerGlobalScope;

/**
 * Deliberately NOT using the library's defaultCache: it stores page documents and API responses,
 * and this app shows authenticated sales and stock data. What is stored:
 *  - the build assets (the precache manifest), and
 *  - the DA offline shell (D155): the documents of six DA routes, which are identical for every
 *    person (nothing in them says who is signed in), so a DA can open the sale form with no signal.
 *    Only an exact list of paths may enter that cache, only a plain 200 for the very path asked
 *    (never a redirect to the sign in page), and it is emptied when the person signs out.
 * API answers, the account page and every dashboard page are never stored; the data the DA screens
 * need offline lives in IndexedDB, keyed by person. Any other document goes to the network and, when
 * the network is unavailable, falls back to the static offline page.
 */
const shellPlugin: SerwistPlugin = {
  cacheWillUpdate: async ({ request, response }) =>
    mayKeepInShell(request.url, response) ? response : null,
  // one entry per path, whatever the query string
  cacheKeyWillBeUsed: async ({ request }) => {
    const url = new URL(request.url);
    return new Request(`${url.origin}${url.pathname}`);
  },
};
const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  // A new worker waits until the page asks it to take over (it does not interrupt a task).
  skipWaiting: false,
  clientsClaim: true,
  navigationPreload: false,
  // A route must match for the offline fallback to run: fallbacks fire only when a matched
  // route's handler fails. NetworkOnly stores nothing, so page documents are never cached.
  runtimeCaching: [
    {
      // a navigation to a DA route, or the page asking for it ahead of time (OfflineWarmup)
      matcher: ({ request, url }) =>
        isShellPath(url.pathname) &&
        (request.destination === 'document' || request.headers.get(SHELL_HEADER) === '1'),
      handler: new NetworkFirst({
        cacheName: SHELL_CACHE,
        // a signal that is there but too weak counts as no signal for the page itself
        networkTimeoutSeconds: 4,
        plugins: [shellPlugin],
      }),
    },
    {
      matcher: ({ request }) => request.destination === 'document',
      handler: new NetworkOnly(),
    },
  ],
  fallbacks: {
    entries: [
      {
        url: '/~offline',
        matcher: ({ request }) => request.destination === 'document',
      },
    ],
  },
});

serwist.addEventListeners();

// A new build changes the files the cached documents point to: start from an empty shell, the page
// fills it again the next time it has a signal.
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.delete(SHELL_CACHE));
});

// ---- push notifications (D147) ----------------------------------------------------------------
// The server sends { title, body, url, tag }. A notification is only a pointer to a screen: the
// page behind it asks the server again, so nothing private is kept here. Reading the message and
// choosing the page to open are in src/lib/push-message.ts, where they are tested.

self.addEventListener('push', (event) => {
  let raw: unknown = null;
  try {
    raw = event.data?.json();
  } catch {
    // a message without readable data still shows the app name
  }
  const data = parsePushData(raw);
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      tag: data.tag,
      icon: '/icons/192.png',
      badge: '/icons/favicon-32.png',
      lang: 'id',
      data: { url: data.url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const asked = String((event.notification.data as { url?: unknown } | null)?.url ?? '/');
  const target = safeTarget(asked, self.location.origin);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows[0];
      if (open) {
        await open.focus();
        if ('navigate' in open) await open.navigate(target).catch(() => undefined);
        return;
      }
      await self.clients.openWindow(target);
    })(),
  );
});
