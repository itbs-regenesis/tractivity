# Phase 3 report: Stock initialization and sales

Status: complete. Waiting for the owner to say "lanjut".
Gate: `pnpm verify` exit 0 (236 unit + 367 integration tests, production build);
`pnpm test:e2e` 128 passed, three runs in a row; `pnpm db:reconcile` zero drift on the dev
database after those runs (1.643 positions); `pnpm perf:bundle` 162.8 KB gzip against 200 KB.

## What was built

- **Promotion engine** (`src/domain/promo`, `docs/PROMO_ENGINE.md`): all nine types, the
  resolution order of spec 4.5, structured explanations. 37 unit tests including property tests.
- **Sale flow** (`src/server/services/sales.ts`, ADR 0007): server authoritative pricing,
  `PRICE_CHANGED` with the new pricing, idempotency, last unit race, gifts, capped promotions,
  backdated corrections, void with stock reversal.
- **Opening stock**: one time wizard per outlet, single SKU opening for later SKUs.
- **BA screens**: Jual (cart preview with the same engine, confirm, receipt, undo), Stok (filters,
  wizard), Riwayat (by day, detail, void).
- **API**: 8 new operations (stock, opening, catalog, sales, void); OpenAPI regenerated.

## How to verify

```
pnpm dev:up && pnpm db:migrate && pnpm db:seed
pnpm verify && pnpm test:e2e
```
Sign in as `ba01` / `Uriage-Demo-2026`, change the password, choose an outlet, count the stock
(Stok), sell "Serum Hidrasi Intensif" (Jual): the cart shows `Rp 310.500` with the 10 percent
promotion; "Batalkan penjualan" puts the stock back.

## Problems found and fixed during the phase

1. The property test found a real engine bug on a stress run: a second basket promotion was
   allocated over the original line amounts instead of what each line had left, so a line could
   go negative. Fixed; the counterexample is a regression test; 40.000 runs pass.
2. The opening count needed about 100 sequential queries for 31 SKUs and timed out in the e2e run
   under load. The ledger now locks, inserts and updates balances in three statements. A mutation
   check (removing `FOR UPDATE`) still fails the concurrency, deadlock and sale tests.
3. Lists with long unbreakable text widened the page at 320 px (grid min-content); fixed with
   `grid-cols-1` and covered by a 320 px e2e test.
4. The first e2e test after a fresh build sometimes timed out on cold server paths; the e2e global
   setup now warms the server.
5. Void and sale transactions took locks in different orders (promotions vs balances), a possible
   deadlock; both now use the order in ADR 0007.

## Known gaps

- No promotion builder, simulator or conflict warning yet (A46); promotions come from the seed.
- No camera barcode scan yet (A49), no void or return requests (Phase 4), no outlet switch
  confirmation dialog (cart is simply reset for the new outlet), no supervisor sales browser or
  backdated entry screen (API only).
- Offline sales and how they are priced on sync are Phase 7.
- `pnpm verify` and the integration tests need Docker running.
