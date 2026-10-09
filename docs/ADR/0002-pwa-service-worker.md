# ADR 0002: Service worker with @serwist/turbopack and no default cache

Status: accepted (Phase 0, verified by a spike)

## Context

The app must be installable and keep working with weak signal. Next.js 16 builds with Turbopack by
default. The usual `@serwist/next` plugin is webpack based and does not register a worker under
Turbopack builds. The app also shows authenticated sales and stock data on phones that may be
shared or lost.

## Decision

- Use `@serwist/turbopack`: the worker source `src/app/sw.ts` is bundled by esbuild at build time
  and served from a route handler at `/serwist/sw.js` with `Service-Worker-Allowed: /`.
- Do not use the library's `defaultCache`. The worker precaches build assets (`/_next/static/*`)
  and `/~offline` only. Document requests use `NetworkOnly`; if the network fails the matching
  catch handler returns the offline page. A route must match for the fallback to fire.
- `skipWaiting: false`: a new worker waits until the user accepts an update prompt (offline phase).
- Registration uses `SerwistProvider` with `cacheOnNavigation` and `reloadOnOnline` off.
- Authenticated API responses are never stored by the worker. Reference data caching (products,
  outlets) is added later, scoped and cleared on sign out.

## Spike result

In a production `standalone` build the worker registers with scope `/`, the offline page is
shown when the network drops, and the cache holds only `/_next/static/*` and `/~offline`. Covered
by `tests/e2e/pwa.spec.ts`.

## Consequences

- Offline reading of previously visited pages is intentionally not provided by the worker; the
  offline phase delivers an app shell and the sales outbox (IndexedDB) instead.
- The precache is about 745 KiB across 20 entries today and grows with the build.
- Docker builds have no `.git`; set the `APP_REVISION` build argument so the offline page revision
  changes per release.
- `esbuild` is a build time dependency; its native binary ships as an optional package, so its
  install script stays denied.
