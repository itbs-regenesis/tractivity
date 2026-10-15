# Phase 6 report: Supervisor dashboard and analytics

Status: complete. Waiting for the owner to say "lanjut".
Gate: `pnpm verify` exit 0 (259 unit + 632 integration tests, production build);
`pnpm test:e2e` 184 passed, twice in a row; `pnpm db:reconcile` zero drift (6.355 positions);
`pnpm perf:bundle` 166.2 KB gzip against 200 KB. Dashboard queries: `docs/PERFORMANCE.md`.

## What was built

- **Analytics** (`src/server/services/analytics.ts`): the definitions of 4.10 for KPIs with the
  previous equal period, breakdowns by outlet, BA, SKU and day, sell-through, days of cover,
  restock suggestions, weekday and hour heatmap, promotion performance, anomaly flags,
  positions of the BAs and a live feed. Verified against independent SQL, including month edges
  at 23:59:59 and 00:00:00 Jakarta time.
- **Daily fact tables** (ADR 0008): what took the dashboard from 900 ms to under 50 ms.
- **Screens**: dashboard, analytics tabs with sortable tables, stock matrix with ledger drill
  down, restock suggestions with a one step restock, sales browser with void and backdated
  correction, promotion manager with a simulator that can try an unsaved draft, audit log
  viewer, settings, and a printable monthly summary.
- **Exports**: sales, ledger, target attainment and promotion performance as CSV and XLSX,
  streamed, audited and rate limited.
- **Seed**: 60 days of history through the real services (`pnpm db:seed`), eleven demo
  promotions, and `pnpm db:seed:load` for the million line dataset.

## How to verify

```
pnpm dev:up && pnpm db:migrate && pnpm db:seed          # about 2 minutes with history
pnpm verify && pnpm test:e2e
pnpm db:seed:load && pnpm perf:report                   # about 4 minutes, writes docs/PERFORMANCE.md
```
Sign in as `spv1` / `Uriage-Demo-2026`: Dasbor, Analitik, Stok (Matriks), Penjualan, Promo
(Simulator), Pengaturan, Log audit.

## Problems found and fixed during the phase

1. The first dashboard queries scanned the sale lines many times; moving to one grouped pass
   helped twice, the fact tables solved it (ADR 0008).
2. Test fixtures left promotions active for every outlet, which changed the prices in the test
   files that ran after them; fixtures now pause what they create.
3. The anomaly panel shows the latest ten adjustments, and another test's random adjustments
   pushed the fixture out; the fixture is now the newest.
4. Wide tables were not keyboard scrollable (axe `scrollable-region-focusable`); one
   `ScrollRegion` component fixes every table.

## Known gaps

- The supervisor dashboard refreshes the people and activity panels every minute; live updates
  by server push come in Phase 7.
- Promotion performance for basket and gift promotions counts the units of the orders they
  touched, not an uplift against a control (A81 note).
- The business name setting is stored but not yet shown in the headers.
- Bulk approval of safe requests (8.4.4) is not built; requests are decided one by one.
- Lighthouse numbers are measured in Phase 8 with the deployed build.
