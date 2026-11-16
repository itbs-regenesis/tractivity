/// <reference lib="esnext" />
/// <reference lib="webworker" />

import { NetworkOnly, type PrecacheEntry, Serwist, type SerwistGlobalConfig } from 'serwist';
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
 * and this app shows authenticated sales and stock data. Only build assets (the precache
 * manifest) are stored; every navigation and API call goes to the network. When the network is
 * unavailable, a document request falls back to the static offline page.
 * Runtime caching of reference data (products, outlets) is added with the offline phase, scoped
 * and cleared on sign out.
 */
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
