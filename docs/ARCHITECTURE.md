# Architecture

Status after Phase 0. Sections for the database, ledger, auth, promo engine and realtime are
filled in by the phases that build them; what exists today is described as it is.

## Shape

One Next.js app running as a long lived Node server (`output: 'standalone'`) in Docker, in front
of one PostgreSQL database. No serverless, no message broker, no third party service.

```
Android phone (PWA)  --HTTPS-->  Caddy (TLS, headers)  -->  Next.js app  -->  PostgreSQL 18
        |                                                       |
   service worker                                    proxy.ts: request id + nonce CSP
   (build assets, offline page)                      route handlers -> services -> DB
```

## Layers (`src/`)

| Folder | Role | Rule |
|---|---|---|
| `domain/` | Pure business logic: promo engine, rounding, targets, ledger rules, analytics | No framework imports, no I/O, near 100% unit tested |
| `server/` | Use cases (services), repositories, policies, config, logger, security helpers | Services own transactions and write audit records |
| `app/api/v1/` | Thin HTTP adapters | Authenticate, authorize, validate with Zod, call a service, map errors. No business logic |
| `app/ba/`, `app/spv/` | Role specific UI | URL prefixes (route groups would collide on `/`) |
| `components/` | `ui/` (shadcn kit), `app-shell/`, `states/` | Text comes from the i18n dictionary |
| `lib/` | Shared pure helpers: i18n, theme, brand, utils | |
| `styles/` | `tokens.css` (single place for a rebrand), `globals.css` | |

Present in Phase 0: `server/config.ts` (typed environment, fail fast), `server/logger.ts`,
`server/db/client.ts` (pool and ping), `server/security/csp.ts`, `server/theme.ts`, `proxy.ts`,
`instrumentation.ts`, the two shells, the health endpoints, the service worker.

## Request path

1. `src/proxy.ts` runs for every page and API request (static assets and the worker are skipped).
   It keeps a well formed `x-request-id` or mints one, creates a fresh nonce, and sets the
   `Content-Security-Policy` on the request (so Next can stamp its scripts) and the response.
2. Because every response carries a unique nonce, pages are rendered per request (dynamic).
   That is acceptable for an authenticated app and is the documented Next.js approach.
3. Route handlers and server components read `x-request-id` and `x-nonce` from the request.
4. (Phase 2) A shared guard verifies the session and, for state changing calls, the `Origin` and
   `Host` headers and a required custom header, before any handler code runs.

## Configuration

`src/server/config.ts` validates the environment with Zod and throws one `ConfigError` listing
every problem without echoing values. `instrumentation.ts` calls it when the server starts, so a
broken deployment never becomes "healthy". During `next build` it is skipped. Secrets can come
from Docker secrets using the `NAME_FILE` convention.

## Health

- `GET /api/health`: liveness. Never touches the database.
- `GET /api/ready`: readiness. 200 when the database answers within 2 s, otherwise 503. The
  migrations check is added in Phase 1.

## PWA

Installable (manifest and generated icons from `BRAND` tokens). The service worker
(`src/app/sw.ts`, served by `app/serwist/[path]/route.ts` with `Service-Worker-Allowed: /`)
precaches build assets only; page documents are network only with an offline fallback page.
See ADR 0002 and ASSUMPTIONS A13.

## Testing

- Unit (Vitest): tokens contrast, config, CSP, logger redaction, rules guard, brand sync.
- End to end (Playwright, Pixel 7 and Desktop Chrome) against the production standalone
  server: shells, navigation, theme persistence, axe in both themes, CSP wiring, manifest,
  service worker scope, offline fallback, cache contents.
- Integration tests against real PostgreSQL (Testcontainers) start in Phase 1.

## Not built yet

Database schema and ledger (Phase 1), authentication and authorization (Phase 2), selling and
the promotion engine (Phase 3), requests and approvals (Phase 4), targets (Phase 5), analytics,
realtime, push, offline outbox, exports and deployment (later phases).
