# ADR 0004: Append only stock ledger with a locked balance projection

Status: accepted (Phase 1)

## Context

Stock accuracy is the most important property of the system. Many BAs sell at the same time,
phones retry requests, and supervisors correct counts. A bare "quantity" column that is updated
in place loses history and is easy to corrupt. We need to answer "why is it 3?" and to prove that
no unit was created or lost.

## Decision

- `stock_movements` is an append only ledger of signed deltas, one row per change, with a typed
  reason (`opening`, `sale`, `void_sale`, `return_in`, `restock_in`, `adjustment`, `gift_out`).
  Corrections are new rows, never edits.
- `stock_balances(outlet_id, product_id)` is a projection kept equal to the sum of the ledger.
  It is updated in the same transaction as the movement.
- **Concurrency**: the ledger service creates the balance row if missing, then locks every
  affected row with `SELECT ... FOR UPDATE`, always in one sorted (outlet, product) order. It then
  applies the movements in the caller's order against the locked quantities, refuses the whole
  call with `STOCK_INSUFFICIENT` if any step would go below zero, inserts the movements, and sets
  each balance once. The caller owns the transaction (the function takes a transaction type), so
  a sale, its movements and its receipt number commit or roll back together.
- **Defense in depth**: a CHECK keeps `qty_on_hand >= 0`; a CHECK keeps each movement's sign
  consistent with its type; the app role has only INSERT and SELECT on the ledger; triggers raise
  on UPDATE, DELETE and TRUNCATE even for the table owner.
- **Proof**: `pnpm db:reconcile` compares every balance with its ledger sum and reports every
  drift (including a balance with no movements and movements with no balance row).

## Consequences

- Two BAs selling the last unit: exactly one succeeds (tested with real concurrent
  transactions, repeated). Opposite order multi SKU sales cannot deadlock (tested; the same
  pattern without ordered locking is shown to deadlock in a control test).
- A model based property test (`fast-check`) applies random single and batch movements across
  outlets and SKUs against both an in memory model and the real database and requires them to
  agree and to reconcile with zero drift. Removing `FOR UPDATE` or the sorted order makes the
  right tests fail (checked by deliberate sabotage).
- Row locks are held until commit, so a sale should record movements late in its transaction.
- The receipt counter row serializes sales of one outlet on one day at the point it is bumped
  (`nextReceiptNo`); call it last. At the expected volume (about 12 users) this is negligible.
- Reading current stock is a single indexed row; history and "days of cover" read the ledger.
- Changing the ledger rules later means a migration that drops and recreates the trigger on
  purpose; nobody can do it by accident.
