# Dependencies

Every dependency is pinned to an exact version and justified here. The lockfile is committed.
Install scripts are denied by default (see `pnpm-workspace.yaml`). Add a row in the same commit
that adds a package; remove the row when the package goes.

## Runtime (`dependencies`)

| Package | Why it is needed | Notes |
|---|---|---|
| next | App framework: routing, server rendering, route handlers, `proxy.ts`, standalone output | Telemetry disabled |
| react, react-dom | UI runtime required by Next | |
| zod | One source of truth for API contracts and typed config validation | v4 |
| pino | Structured JSON logs with redaction | Never log passwords, tokens, endpoints |
| postgres | PostgreSQL driver (postgres.js). Chosen for built in `LISTEN/NOTIFY` with reconnect, used by realtime | Drizzle sits on top of it; see ADR 0005 for the serializer rule |
| drizzle-orm | Typed schema, query builder and migrator over postgres.js. Pinned to 0.45.3: 0.45.4 was inside the release age window | Stable line; 1.0 is still a release candidate |
| uuid | UUIDv7 primary keys (time ordered), generated in the app | |
| radix-ui | Accessible unstyled primitives behind the shadcn/ui components (dialog, sheet, select, tabs, switch, label, slot) | Single package, tree shaken |
| class-variance-authority | Variant API for component styles (buttons, badges, tabs) | Used by shadcn components |
| clsx, tailwind-merge | `cn()` helper: conditional classes and conflict free Tailwind merging | `src/lib/utils.ts` |
| lucide-react | Icon set. Pinned to 1.52.0 because 1.53.0 was too new for the release age gate | Icons are resolved on the client by key |
| @fontsource-variable/plus-jakarta-sans | Self hosted font. No Google Fonts CDN (on premise, devices may be offline) | Latin subset is loaded |
| get-nonce | Lets the request CSP nonce reach `react-style-singleton`, which Radix uses to lock scroll | 15 lines; already a transitive dependency |
| serwist, @serwist/turbopack | Service worker: precache and offline fallback. The webpack plugin `@serwist/next` does not register under Turbopack | See ADR 0002 |

## Build and test (`devDependencies`)

| Package | Why |
|---|---|
| typescript | Type checking. Held at 6.0.3, see ASSUMPTIONS A2 |
| @types/node, @types/react, @types/react-dom | Type definitions |
| tailwindcss, @tailwindcss/postcss | Styling engine and its PostCSS plugin |
| tw-animate-css | Enter and exit animation utilities used by sheet and dialog |
| esbuild | Bundles the service worker at build time (not used at runtime) |
| @biomejs/biome | Lint and format in one tool |
| vitest, @vitest/coverage-v8 | Unit and integration tests, coverage |
| @playwright/test, @axe-core/playwright | End to end tests on mobile and desktop viewports, accessibility checks |
| simple-git-hooks | Pre commit hook (lint, typecheck, unit tests) |
| drizzle-kit | Generates SQL migrations from the TypeScript schema (`pnpm db:generate`); never used at runtime |
| tsx | Runs the TypeScript database scripts (`db:migrate`, `db:reset`, `db:reconcile`) with the `@/` path alias |
| fast-check | Property based tests: money, dates, and the ledger model test |
| @testcontainers/postgresql | Starts a real PostgreSQL 18 for the integration suite, bootstrapped with the production role scripts |

## Transitive packages worth knowing

- `@swc/core` comes in through `@serwist/turbopack`. Its install script is denied; the native
  binary ships as an optional package.
- `ssh2`, `cpu-features`, `protobufjs` come through Testcontainers (Docker client). Their install
  scripts are denied; they work without the optional native speedups.
- `react-remove-scroll`, `react-style-singleton` come through Radix and inject a `<style>` tag
  at runtime (the reason for `get-nonce`).

## Added in later phases (planned, not installed)

@node-rs/argon2 (password hashing), @tanstack/react-query, recharts, dexie (offline outbox),
web-push, exceljs, motion, a barcode decoder fallback (@zxing/browser).

| @node-rs/argon2 | argon2id password hashing with prebuilt binaries (no node-gyp in Docker); listed in `serverExternalPackages` |

| exceljs | Streaming XLSX writer for the exports (4.4.0). Kept out of the server bundle (`serverExternalPackages`) |

## Rejected

| Package | Reason |
|---|---|
| sonner | Injects an un-nonced `<style>` tag at runtime; incompatible with the strict CSP. Toasts use Radix Toast |
| next-themes | Needs an inline script for no flash; theme is a cookie plus a server action |
| cn (npm) | Duplicates our own `cn()` helper |
| @serwist/next | Webpack based; does not register under Turbopack builds |
