# Progress, Revision 9 (2026-11-30)

The app is live (SPV since the launch), DA start on 2 December. The owner asked for four things: the October DA sales history, a DA who works at
many stores in many regions, a complete Help page, and a list of what still needs fixing before the next deploy.

## Done

- **Store assignment (D167).** Table `ba_outlets` (migration 0011, additive, migration test). Service `workplaces.ts`; routes
  `GET/PUT /users/{id}/workplaces` (staff; SPV only for DA); "Atur toko kerja" dialog and the "Toko kerja" column on the Pengguna page; the DA start
  screen lists exactly the assigned stores with their region and the server refuses any other (`OUTLET_NOT_ALLOWED`). Fallback to the main region
  while nothing is assigned. Main region optional, set from the stores when empty. `pnpm assign:stores` (plan, `--apply`) loads sheet COVERAGE BA:
  on a copy of the real names it matched 4 DA and 34 stores with no unknown store; Sekti is not in the sheet. Tests: 9 integration, 1 migration,
  1 e2e (phone and desktop). Purge of demo data removes their assignments.
- **October history (D168).** `planSalesReport` (pure, 4 unit tests) and `pnpm history:sales` (check by default, `--apply --backup-done`, refuses a
  database with demo data) on the tested history importer; integration test for write, idempotence and a day that already exists. Check on the real
  file: 58 lines, 41 days, 65 units, 46 November lines not read, 0 skipped. Mapping files in `data-history/prep/oktober` (not committed).
- **Help (D170).** 8 DA sections and 23 staff sections (filtered by role), steps, columns, formulas, examples, table of contents and search.
  Three stale texts fixed while writing it.
- **Build hygiene (D169).** File tracing copied the whole project (Excel files, `secrets/`, `data-history/`) into `.next/standalone`;
  excluded in `next.config.ts`, `.dockerignore` widened, `scripts/check-standalone.mjs` runs after every build.

## Not done here (owner)

- Run the runbook on the server (migration 0011, `assign:stores --apply`, October `history:sales --apply`).
- Assign Sekti's stores by hand.
- Confirm the two judgement mappings in `data-history/prep/oktober` (Lippo Mall Pluit, Thermal apricot micellar water).
