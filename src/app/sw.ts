/// <reference lib="esnext" />
/// <reference lib="webworker" />
import { NetworkOnly, type PrecacheEntry, Serwist, type SerwistGlobalConfig } from 'serwist';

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
