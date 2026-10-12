# ADR 0007: How a sale is recorded

Status: accepted (Phase 3)

## Context

A sale touches money (totals, discounts, a receipt number), stock (the ledger and its balances)
and counters (promotion uses). Two BAs may sell the last unit at the same time, a phone may
retry a request, and a supervisor may change a price while a cart is open. None of these may
produce a wrong total, negative stock, a duplicate sale or a deadlock.

## Decision

`createSale` runs in one transaction, in this order:

1. **Idempotency first.** If `(created_by, client_uuid)` already exists, return that sale
   (HTTP 200, `replayed: true`). A concurrent duplicate loses on the unique index and returns
   the winner's sale.
2. **Authorization from the server's own state.** A BA must be at the outlet named in the
   request (their active outlet today); the time window `[now - 48h, now]` applies. A supervisor
   can only enter a backdated correction with a reason.
3. **Load and lock.** Active products, resolved prices, running promotions (capped ones locked
   in id order), then the stock balance rows of the cart and of possible gifts, locked in sorted
   `(outlet, product)` order. Gift availability is decided on those locked numbers.
4. **Price.** The same pure engine the browser uses. If its grand total differs from the one
   the client showed, throw `PRICE_CHANGED` with the full new pricing. Nothing is written.
5. **Ledger.** `recordMovements` writes the `sale` and `gift_out` movements; it refuses with
   `STOCK_INSUFFICIENT` ("Stok tidak cukup: tersisa N") before anything is stored.
6. **Receipt number, last.** `nextReceiptNo` takes the per outlet per day counter row, which
   serializes that outlet's sales only for the short remainder of the transaction. A rollback
   rolls the counter back, so a failed sale leaves no gap.
7. **Rows.** The order, its lines (with name, SKU and price snapshots), the flat
   `order_promotions`, the promotion use counters and the audit record.

`voidSale` takes locks in the same order (promotions, balances) and writes `void_sale`
movements for every line, gifts included, before changing the order status.

## Consequences

- Prices and promotions are never trusted from the client; the client total only detects that the
  screen is out of date.
- The lock order is fixed, so the concurrency tests (last unit, capped promotion, burst of retries)
  pass without deadlocks.
- The hot spot is one outlet and one day's receipt counter, which fits a team of ten BAs.
- A sale priced under a capped promotion that ran out between preview and save returns
  `PRICE_CHANGED`, never a silently different total.
