# Progress log: Revision 8

Working branch: `launch-production`. Source of requirements: `docs/PROMPT_REVISI_8.md`. This file is appended to after
every phase: what was done, what was decided, what is open.

## R0. Preflight

Date: 2026-11-23.

### Repository state found

- Branch `launch-production`, HEAD `eaae394`.
- Uncommitted work that belongs to the launch preparation and was already present: the history importer
  (`src/domain/history/*`, `src/server/services/history-import.ts`, `scripts/import-history.ts`,
  `scripts/history-preview.ts`, `scripts/lib/history-xlsx.ts`, their unit and integration tests), the `history:import`
  package script and two lines in `.gitignore`.
- **Uncommitted change in `src/app/login/page.tsx` that is not part of this revision.** The change is a single line of
  trailing whitespace (`  ` before the closing brace of `LoginPage`). It has no semantic content. The repository formatter
  (Biome) rejects it, and the pre-commit hook runs the lint, so it could not stay as it was and still allow a commit.
  Biome normalised the whitespace. No behaviour of the login page changed. Reported here as the prompt requires.

### Baseline

| Check | Result before any change of this revision |
|---|---|
| `pnpm quality` | Failed: one `check:rules` violation (the word "promotion" in a comment of `src/domain/history/spv.ts`), five Biome formatting errors in the importer files and `login/page.tsx`, five `noUnsafeOptionalChaining` errors in `tests/integration/history-import.test.ts` |
| `tests/integration/history-import.test.ts` | Had never been run. After the lint fix it passes (4 of 4). No importer defect surfaced |
| `pnpm quality` after the fixes below | Green (526 unit tests) |

Fixes made in R0: comment wording in `spv.ts` (the rule was not weakened), formatter run over the importer files, the
integration test reads its first row through a small `one()` helper that fails loudly instead of using `?.` inside
`as Date`.

Full integration baseline: see the entry below once it has finished.

### Full integration baseline

`pnpm test:integration` after the R0 fixes: 24 files, 1296 tests, all passed (517 s). This is the baseline for every later phase.

### Root causes already established while reading code (confirmed by tests in their phases)

- Session never ends (R3.4): `SESSION_IDLE_MS` in `src/server/auth/sessions.ts` is 30 days and the cookie carries
  `Max-Age` of 30 days, so neither the 20 minute rule nor closing the browser could end a session. Every authenticated
  request also slides the expiry (once an hour), including background requests.
- Offline sale (R4): `src/app/sw.ts` registers `NetworkOnly` for every `document` request with the fallback `/~offline`, so
  a navigation to the sale form while offline always shows the offline page.

## R0 commit

Committed as "R0: preflight, importer baseline fixes".
