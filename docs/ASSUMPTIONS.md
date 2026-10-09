# Assumptions and decisions

Format: **decision**, reason, how to change it. Newest phase last. Anything the owner should
double check is marked **(owner: confirm)**.

## Phase 0

### A1. The master prompt was truncated (RESOLVED)
The first paste was cut off in the middle of Phase 5. The owner then sent the full text, saved
verbatim as `docs/SPEC.md`. `docs/PLAN.md` and `CLAUDE.md` now use the real Phase 5 to 8
definitions, the Definition of Done (section 17), the edge case checklist (section 18, tracked in
`docs/EDGE_CASES.md`) and the mandatory report format (section 19). The inferred Phase 6 to 8
split was wrong in detail: SSE moved to Phase 7, exports and the promo manager to Phase 6.

### A2. TypeScript is pinned to 6.0.3, not 7.x
Reason: 7.x is the native port and has no JavaScript compiler API, which `next build` uses for
its type check; typescript-eslint also caps at below 6.1. Change: bump `typescript` when Next.js
documents TS 7 support, then run `pnpm verify`.

### A3. Biome replaces ESLint and Prettier
Reason: one tool, fewer dependencies, fast pre commit. The prompt allows either. Rules beyond
Biome's live in `scripts/check-rules.ts`. Change: add ESLint alongside if a needed rule is missing.

### A4. pnpm is installed with `npm install -g`, not corepack
Reason: `corepack enable` needs write access to `C:\Program Files\nodejs`, which needs admin
rights on this machine. The version is still pinned in `packageManager`. Change: on the Linux
server use `corepack enable`.

### A5. `lucide-react` is pinned to 1.52.0
Reason: 1.53.0 was published one day before and pnpm's release age gate held it back. pnpm
silently added an exclusion for it; that was reverted so the gate stays intact. Change: bump once
the version is old enough. Never add `minimumReleaseAgeExclude` entries.

### A6. Install scripts are denied by default
`pnpm-workspace.yaml` `allowBuilds` sets `simple-git-hooks`, `esbuild` and `@swc/core` to false.
Reason: supply chain safety. `simple-git-hooks` is run by our own `prepare` script; esbuild and
swc ship their binaries as separate optional packages, and esbuild was verified to run without
its postinstall. Change: set a package to true only with a written reason.

### A7. URL prefixes `/ba` and `/spv` instead of route groups
Reason: route groups do not change the URL, so both roles would collide on `/`. `CLAUDE.md`
section 4 reflects this. Change: not recommended.

### A8. Phase 0 has no authentication
Reason: auth is Phase 2 by the plan. `/` is a temporary entry page linking to both shells, and
the shells render without a guard. Do not deploy Phase 0 anywhere reachable. Change: Phase 2
replaces `/` with a login redirect and adds server side guards.

### A9. Navigation entries for unbuilt screens are disabled, not hidden or dead
They render as non links with a "Segera" label. Reason: shows the final information
architecture without 404 links. Change: set `available: true` in
`src/components/app-shell/nav-config.ts` in the phase that builds the screen.

### A10. CSP: nonce for scripts and styles, `'unsafe-inline'` only for style attributes
`style-src-attr 'unsafe-inline'`. Reason: Radix, charts and positioned popovers set `style=""`
attributes. Style attributes cannot run script, so this does not weaken script protection.
`worker-src 'self'` is explicit because `strict-dynamic` makes browsers ignore `'self'` under
`script-src`. `upgrade-insecure-requests` is added only when `APP_URL` is https. Change: tighten
once no library needs style attributes.

### A11. The request nonce is passed to a client component
`NonceBridge` hands the nonce to `react-style-singleton` (through `get-nonce`) so Radix scroll
lock can inject its style tag. Reason: without it the strict CSP blocks the tag and dialogs do
not lock scroll. Trade off: the nonce appears in the page payload; an attacker would already
need script execution to read it. Change: remove if Radix stops injecting styles.

### A12. `sonner` was removed; toasts will use Radix Toast
Reason: sonner injects an un-nonced `<style>` tag at runtime, which the strict CSP blocks. A toast
component is built in the phase that first needs one (Phase 2 or 3) so there is no untested code
now. Change: none needed.

### A13. Service worker does not use the library default cache
`src/app/sw.ts` precaches build assets only; document requests are `NetworkOnly` with an offline
fallback page; `skipWaiting` is false; `cacheOnNavigation` and `reloadOnOnline` are off. Reason:
the default stores pages and API responses, which are authenticated data on a possibly shared
phone; `reloadOnOnline` could discard an unsaved cart; an update must wait for the user's
accept. Change: the offline phase adds scoped reference data caching (products, outlets) that is
cleared on sign out, and the update prompt.

### A14. Theme is a cookie plus a server action, no theme library
`light-dark()` tokens follow the system by default; the cookie forces light or dark. Reason: no
inline script (CSP), no extra dependency, no flash because the server sets `data-theme`.

### A15. Money in JavaScript is a safe integer `number`
Database `bigint` is read with Drizzle `mode: 'number'`; helpers assert `Number.isSafeInteger`.
Reason: 1,000,000 lines at Rp 500,000 is 5e11, far below 2^53 (9e15). Change: switch to `bigint`
in JS only if totals can approach 9e15 (they cannot for this business).

### A16. PostgreSQL 18, volume mounted at `/var/lib/postgresql`
Reason: 18 is the current stable major (19 is beta). 18 images store data in a versioned
subdirectory, so the volume mounts one level above the old `.../data` path.

### A17. Development database credentials are public by design
`docker/compose.dev.yml` binds to 127.0.0.1 only and uses throwaway passwords. Production uses
Docker secrets (`*_FILE`) and never these values. Change: n/a.

### A18. Next.js telemetry is disabled
Run `next telemetry disable` (done on this machine), `NEXT_TELEMETRY_DISABLED=1` in `dev:up`,
`pnpm start`, and later in the Docker image. Reason: no external telemetry (prompt section 1).

### A19. `/api/ready` reports migrations as `not_checked`
The migrations table does not exist until Phase 1. The check is added then.

### A20. Dev `.env` is created automatically
`pnpm dev:up` copies `.env.example` to `.env` when missing. `.env` is gitignored. The values are
development only.

### A21. End to end tests run on 127.0.0.1:3100 against the standalone build
Reason: parity with the Docker image and no `localhost` IPv4/IPv6 ambiguity. Run `pnpm build`
first (`pnpm verify:e2e` does). Every test fails on a console error or CSP violation.

### A22. JavaScript budget headroom is small **(owner: confirm direction before Phase 3)**
Measured with `pnpm perf:bundle` (compressed JS a cold visitor downloads): `/` 158.5 KB, `/ba`
175.7 KB, `/spv` 176.1 KB, against a 200 KB budget for the BA Sell route. The framework baseline
(React and Next client runtime, about 117 KB) cannot shrink, and the Sell route has to fit its
cart, pricing and promo engine into roughly 24 KB on top of the BA shell. Known ways to reclaim
space, to apply when Sell is built and measured: replace `SerwistProvider` with a small custom
registration (about 5.5 KB gzip saved), load the barcode decoder, charts and Dexie lazily, and
avoid TanStack Query on the Sell route. The budget is checked by `pnpm perf:bundle` in every
phase report.

### A23. `next dev` agent file generation is disabled
`agentRules: false` in `next.config.ts`. Reason: Next 16.3+ writes an `AGENTS.md` into the repo on
every `next dev`; the text contains em dashes (forbidden here) and would leave the working tree
dirty. `CLAUDE.md` already instructs readers to use the docs bundled in `node_modules/next/dist/docs`.
Change: remove the option to let Next manage `AGENTS.md`, and commit the generated file.

### A24. The seed grows with the features
`pnpm db:seed` must use the app's own services, so it cannot be written before them. It is
extended phase by phase (schedule in `docs/PLAN.md`); the 60 day history with voids, returns and
targets lands in Phase 5 because that phase's done criterion is an SQL check on seeded data.
Change: none needed.

### A25. Two reports per phase
The owner's section 19 format (seven sections, nothing else) is the reply at the end of a phase.
Longer working notes go to `docs/reports/phase-N.md`. The Phase 0 report was first written in a
different structure and was reissued in the required format.

### A26. The browser is not allowed to reach any other origin
Every Playwright test fails on a request to an origin other than the app's own. This is the
"works with outbound internet blocked" rule from the Definition of Done, enforced from Phase 0
instead of checked once at the end. Web Push delivery is the documented exception in Phase 7.
