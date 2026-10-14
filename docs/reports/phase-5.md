# Phase 5 report: Targets and BA home

Status: complete. Waiting for the owner to say "lanjut".
Gate: `pnpm verify` exit 0 (249 unit + 499 integration tests, production build); `pnpm test:e2e`
152 passed, three runs in a row; `pnpm db:reconcile` zero drift (4.371 positions);
`pnpm perf:bundle` 164.5 KB gzip against 200 KB.

## What was built

- **Targets**: monthly revenue and quantity per BA with optional per SKU rows, a bulk grid for
  supervisors, copy from the previous month, "target belum diisi" for BAs without one.
- **Achievement and pace**: net of discounts and approved returns (A67), linear projection,
  daily amount needed, status on_track, watch, behind (A68). Integer arithmetic only.
- **BA home**: today's sales, rings for revenue and quantity, pace text ("Kamu perlu rata-rata
  Rp X per hari"), SKUs to push, low stock of the outlet, open requests, WhatsApp daily summary.
- **Milestones**: in app notification at 50, 80 and 100 percent of the revenue target.
- **Seed**: targets for this and last month for every BA, per SKU targets for five of them.

## How to verify

```
pnpm dev:up && pnpm db:migrate && pnpm db:seed
pnpm verify && pnpm test:e2e
```
Sign in as `spv1`, open Target, change a BA's target, save. Sign in as that BA: Beranda shows the
rings and the amount needed per day. Sell something and reload: the ring moves.

## Problems found and fixed during the phase

1. The target grid sent every BA's row on save, so two supervisors working at once overwrote each
   other. It now sends only edited rows (A71). Found by the parallel e2e run.
2. The grid reset its fields when the month was resolved after the first load; the month now
   starts from the client's Jakarta month and there is a single load.
3. End to end totals accumulate because sales cannot be deleted; the flows use a fresh BA per run
   (A73).

## Known gaps

- Achievement is computed on read (three aggregate queries per BA); fine for 10 BAs, to be
  measured on the load dataset in Phase 6.
- Supervisor corrections are not credited to a BA's target (A69).
- The supervisor attainment view is the grid itself; leaderboard and team charts are Phase 6.
- Push of milestones is Phase 7.
