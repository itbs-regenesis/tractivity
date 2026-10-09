# ADR 0003: Strict nonce based Content Security Policy

Status: accepted (Phase 0)

## Context

The requirement is a strict CSP: no inline scripts, nonce where needed. Next.js documents a
per request nonce set in `proxy.ts`, which requires dynamic rendering. Several libraries inject
styles at runtime.

## Decision

- `src/proxy.ts` creates a nonce per request and sets `Content-Security-Policy` on the request
  and the response. `script-src 'self' 'nonce-X' 'strict-dynamic'`, plus `'unsafe-eval'` in
  development only.
- `style-src 'self' 'nonce-X'`, and `style-src-attr 'unsafe-inline'` for `style=""` attributes
  that Radix and charts need. Attributes cannot execute script.
- `worker-src 'self'` explicit, because `strict-dynamic` makes browsers ignore `'self'` for
  `script-src`. `connect-src`, `font-src`, `img-src` stay on the same origin. `frame-ancestors
  'none'`, `object-src 'none'`.
- `upgrade-insecure-requests` only when `APP_URL` is https, so a plain http production check
  does not break its own assets.
- `NonceBridge` gives the nonce to `react-style-singleton` (via `get-nonce`) so Radix's scroll
  lock style tag is allowed.
- `sonner` is not used: it injects an un-nonced style tag.

## Consequences

- Every page is rendered per request; there is no static HTML cache for pages.
- The nonce is present in the page payload. An attacker would already need script execution to
  read it.
- Any new library that injects `<style>` or inline `<script>` will fail loudly: every Playwright
  test fails on a console error or a CSP violation (`tests/e2e/fixtures.ts`).
- The policy is built by a pure function, unit tested in `tests/unit/csp.test.ts`.
