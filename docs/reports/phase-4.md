# Phase 4 report: Requests and approvals

Status: complete. Waiting for the owner to say "lanjut".
Gate: `pnpm verify` exit 0 (240 unit + 459 integration tests, production build);
`pnpm test:e2e` 142 passed, two runs in a row; `pnpm db:reconcile` zero drift (2.542 positions);
`pnpm perf:bundle` 163.8 KB gzip against 200 KB.

## What was built

- **Requests**: restock, adjustment, void and return, each from the BA's request through the
  supervisor's decision to the ledger (ADR notes in ASSUMPTIONS A60 to A66).
- **"Terima barang"**: the BA confirms what really arrived; differences stay visible.
- **Supervisor screens**: approvals inbox (edit quantities, reject with reason), stock per outlet
  with direct restock and adjustment, and the opening count for any outlet.
- **Notifications**: in app inbox and a bell with the unread count in both top bars.
- **BA screens**: Permintaan saya, notification inbox, void and return requests from the history
  detail.
- **API**: 11 new operations; the authorization matrix covers all of them.

## How to verify

```
pnpm dev:up && pnpm db:migrate && pnpm db:seed
pnpm verify && pnpm test:e2e
```
Sign in as `ba01` (Permintaan saya, Ajukan restok) and as `spv1` in another browser (Kotak
persetujuan, edit the quantity, Setujui). Back as the BA: notification, Permintaan, Terima barang.

## Problems found and fixed during the phase

1. Voiding a sale that already had approved returns would have put the returned units back a
   second time. The void now refuses (`has_returns`); covered by a test.
2. A return refund by plain division loses rupiah on uneven lines; refunds are computed on
   cumulative units and a property test proves each line refunds exactly what it paid.
3. Parallel e2e specs sharing one BA account changed each other's active outlet; each spec now has
   its own accounts (A66).
4. Notification badge contrast failed axe in dark mode; text now uses the background token.

## Known gaps

- Notifications are not live (bell polls every minute) and there is no Web Push (Phase 7).
- A BA cannot cancel a request after approval; a restock can be received once.
- The supervisor sales browser and the backdated entry screen are still API only.
- Promotion builder, targets and analytics are later phases.
