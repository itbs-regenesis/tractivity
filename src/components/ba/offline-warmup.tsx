'use client';

import { useEffect } from 'react';
import { SHELL_HEADER, SHELL_ROUTES } from '@/lib/offline/shell';

const WARMED_KEY = 'tractivity:shell-warmed';
/** The shell is refreshed at most this often, so a day of use costs six small requests, not hundreds. */
const REFRESH_MS = 6 * 60 * 60 * 1000;

/**
 * While there is a signal, asks for the DA routes once so the service worker keeps them for the
 * times there is none (D155). It does nothing on a device without a service worker, without a
 * signal, or when the shell was refreshed a short while ago. Nothing it does is visible.
 */
export function OfflineWarmup() {
  useEffect(() => {
    if (!('serviceWorker' in navigator) || !navigator.onLine) return;
    let last = 0;
    try {
      last = Number(window.localStorage.getItem(WARMED_KEY)) || 0;
    } catch {
      // storage blocked: warm up anyway
    }
    if (Date.now() - last < REFRESH_MS) return;

    let cancelled = false;
    void (async () => {
      const registration = await navigator.serviceWorker.ready.catch(() => null);
      if (!registration || cancelled) return;
      // the worker must be in charge of this page, or the request would not be kept. On the very
      // first visit it takes charge a moment after it starts, so wait for that (at most 15 seconds).
      if (!navigator.serviceWorker.controller) {
        await new Promise<void>((resolve) => {
          const done = () => resolve();
          navigator.serviceWorker.addEventListener('controllerchange', done, { once: true });
          window.setTimeout(done, 15_000);
        });
      }
      if (!navigator.serviceWorker.controller || cancelled) return;
      const results = await Promise.allSettled(
        SHELL_ROUTES.map(async (path) => {
          const response = await fetch(path, {
            credentials: 'same-origin',
            headers: { [SHELL_HEADER]: '1' },
          });
          // read the body to the end: a response nobody reads keeps its connection open (and a test
          // browser waits for it forever), although the worker has already kept its copy
          await response.arrayBuffer();
        }),
      );
      if (cancelled || results.some((r) => r.status === 'rejected')) return;
      try {
        window.localStorage.setItem(WARMED_KEY, String(Date.now()));
      } catch {
        // fine
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return null;
}
