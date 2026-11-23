# Dependencies

Every dependency is pinned to an exact version and justified here. The lockfile is committed.
Install scripts are denied by default (see `pnpm-workspace.yaml`). Add a row in the same commit
that adds a package; remove the row when the package goes.

## Runtime (`dependencies`)

| Package | Why it is needed | Notes |
|---|---|---|
| next | App framework: routing, server rendering, route handlers, `proxy.ts`, standalone output | 16.4.6 (patch release that closes the two moderate advisories of 16.4.2 to 16.4.4 about `use cache`, which this app does not use; see D50 and D156). Telemetry disabled |
| react, react-dom | UI runtime required by Next | |
| zod | One source of truth for API contracts and typed config validation | 4.6.6, one copy through `overrides` |
| pino | Structured JSON logs with redaction | Never log passwords, tokens or secrets |
| postgres | PostgreSQL driver (postgres.js) | Drizzle sits on top of it; raw SQL on the shared client cannot take Date or object parameters |
| drizzle-orm | Typed schema, query builder and migrator over postgres.js | Pinned to 0.45.3 |
| uuid | UUIDv7 primary keys (time ordered), generated in the app | |
| @node-rs/argon2 | argon2id password hashing with prebuilt binaries (no node-gyp in Docker) | Next keeps it out of the bundle on its own |
| @simplewebauthn/server, @simplewebauthn/browser | Sign in with a fingerprint or face (WebAuthn passkeys, R3.2, D152). Verifies attestation and assertion on the server; wraps `navigator.credentials` in the browser | 14.1.0 and 14.0.0, MIT, one maintained project (Matthew Miller), Node 22 or newer, no native code. Writing the CBOR, COSE and signature checks by hand would be the riskier choice. The browser package is loaded only by the sign in and account screens |
| exceljs | XLSX reading (Guardian reports) and writing (exports) | In `serverExternalPackages`. One moderate advisory (uuid v3/v5/v6 with caller buffers) is accepted, exceljs only uses v4 (D50) |
| recharts | Charts on the dashboard only, loaded lazily with `next/dynamic` so BA screens never carry it | |
| radix-ui | Accessible unstyled primitives behind the shadcn/ui components (dialog, sheet, select, tabs, switch, label, slot) | Single package, tree shaken |
| class-variance-authority | Variant API for component styles | Used by shadcn components |
| clsx, tailwind-merge | `cn()` helper: conditional classes and conflict free Tailwind merging | `src/lib/utils.ts` |
| lucide-react | Icon set. Pinned to 1.52.0 because 1.53.0 was too new for the release age gate | Icons are resolved on the client by key |
| @fontsource-variable/plus-jakarta-sans | Self hosted font, no CDN (devices may be offline) | Latin subset |
| get-nonce | Lets the request CSP nonce reach `react-style-singleton`, which Radix uses to lock scroll | Already a transitive dependency |
| serwist, @serwist/turbopack | Service worker: precache of build assets and the offline page. The webpack plugin does not register under Turbopack | Only build assets are cached, never pages or API answers |

The offline queue uses the browser's own IndexedDB through a small wrapper in `src/lib/offline`
(no Dexie), so there is nothing to add for it.

## Build and test (`devDependencies`)

| Package | Why |
|---|---|
| typescript | Type checking. Held at 6.0.3 |
| @types/node, @types/react, @types/react-dom | Type definitions |
| tailwindcss, @tailwindcss/postcss | Styling engine and its PostCSS plugin |
| tw-animate-css | Enter and exit animation utilities used by sheet and dialog |
| esbuild | Bundles the service worker at build time (not used at runtime) |
| @biomejs/biome | Lint and format in one tool |
| vitest, @vitest/coverage-v8 | Unit and integration tests, coverage |
| @testcontainers/postgresql | Starts a real PostgreSQL 18 for the integration suite, bootstrapped with the production role scripts |
| @playwright/test, @axe-core/playwright | End to end tests on phone and desktop viewports, WCAG checks in both themes |
| fast-check | Property based tests for the KPI engine and date logic |
| drizzle-kit | Generates SQL migrations from the TypeScript schema (`pnpm db:generate`); never used at runtime |
| tsx | Runs the TypeScript scripts (migration, seeds, first Manager, 2FA reset). Also in the Docker `tools` image |
| simple-git-hooks | Pre commit hook (lint, typecheck, unit tests) |

## Transitive packages worth knowing

- `@swc/core` comes in through `@serwist/turbopack`. Its install script is denied; the native
  binary ships as an optional package.
- `ssh2`, `cpu-features`, `protobufjs` come through Testcontainers (Docker client). Their install
  scripts are denied; they work without the optional native speedups.
- `react-remove-scroll`, `react-style-singleton` come through Radix and inject a `<style>` tag
  at runtime (the reason for `get-nonce`).

## Rejected

| Package | Reason |
|---|---|
| sonner | Injects an un-nonced `<style>` tag at runtime; incompatible with the strict CSP |
| next-themes | Needs an inline script for no flash; the theme is a cookie plus a server action |
| dexie | The offline queue is small (open, sale, close); plain IndexedDB is enough |
| @tanstack/react-query | Screens use small hooks (`useAsync`, `usePoll`); a cache layer would add weight for no gain |
| @serwist/next | Webpack based; does not register under Turbopack builds |
| web-push, any barcode decoder | Push notifications and barcode scanning are later steps, not in this release |

## Infrastructure images (Docker)

`postgres:18` (database and backup jobs), `grafana/k6`, `aquasec/trivy`, `returntocorp/semgrep`,
`zricethezav/gitleaks`, `ghcr.io/zaproxy/zaproxy` and `schemathesis/schemathesis` (test and scan tools run
locally from Docker on a developer machine, never on the server and never at run time), `node:24-bookworm-slim` (build and run),
`cloudflare/cloudflared` (tunnel, tag `latest` because the connector must stay current),
`caddy:2` (optional HTTPS in front). See `docker/compose.yml`.
