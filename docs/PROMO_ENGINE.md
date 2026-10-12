# Promotion engine

Code: `src/domain/promo` (`engine.ts`, `types.ts`). Tests: `tests/unit/promo-engine.test.ts`
(every type, the resolution rules, and property tests). Spec: section 4.5.

The engine is a pure function, `priceCart(input) -> result`. It does no I/O, reads no clock and
uses no randomness, so the same input gives the same output. The server runs it to price a sale
(authoritative, `src/server/services/sales.ts`). The sell screen runs the same code to preview the
cart. If the totals differ the server answers `409 PRICE_CHANGED` with its own pricing.

## Money rules

- Integer rupiah only. A percentage is parsed from text such as `"12.50"` into basis points
  (1250) and applied with `round_half_up(amount * bps / 10000)` in BigInt.
- A discount never exceeds what it applies to, and no total is negative.
- Basket discounts are split over the lines by the largest remainder method, so the lines add up
  to the basket discount to the rupiah. Ties on the remainder go to the earlier line.

## Promotion types

| Type | Parameters (`promotions.params`) | Effect |
|---|---|---|
| `PERCENT_OFF` | `percent` | Percent off eligible lines |
| `AMOUNT_OFF_PER_UNIT` | `amount` | Fixed rupiah off every eligible unit |
| `FIXED_UNIT_PRICE` | `unitPrice` | Eligible units sell at this price (never raises a price) |
| `TIERED_QTY` | `tiers[]` of `{minQty, percent}` or `{minQty, amountPerUnit}` | Highest tier reached by the eligible unclaimed units of the cart |
| `BUY_X_GET_Y` | `buyQty`, `getQty`, `rewardProductId?`, `repeatable`, `maxSets?` | Free units (the cheapest, or a named SKU) |
| `BUNDLE_PRICE` | `items[]` of `{productId, qty}`, `bundlePrice`, `repeatable`, `maxSets?` | A set sold at a bundle price |
| `BASKET_PERCENT` | `percent`, `minSubtotal`, `maxDiscount?` | Percent off the basket |
| `BASKET_AMOUNT` | `amount`, `minSubtotal` | Fixed amount off the basket |
| `GIFT_WITH_PURCHASE` | `giftProductId`, `giftQty`, `minSubtotal?`, `requiredProductId?` | A free SKU taken from stock |

Every type except bundles and baskets also accepts `categories` (product categories). The common
fields live in columns: status, period (Asia/Jakarta, end exclusive), weekdays (ISO 1 to 7),
outlets, eligible SKUs, priority (lower first), stacking mode, `max_total_uses`.

## Resolution order

1. **Running promotions.** Status `active`, `startsAt <= at < endsAt`, the weekday of `at` in
   Jakarta, the outlet, and `usesCount < maxTotalUses`.
2. **Claims.** `BUY_X_GET_Y` and `BUNDLE_PRICE`, in priority order, claim units. A claimed unit is
   not eligible for any line promotion.
   - Same pool buy X get Y: the eligible units are sorted most expensive first; `sets` groups of
     X+Y units are claimed and the cheapest Y units of each claimed group are free.
   - With a reward SKU: X eligible units (not the reward SKU) are claimed per set and Y units of
     the reward SKU are free, as many sets as both sides allow.
   - Bundle: sets are limited by the scarcest item; the discount is `sum(price * qty) - bundlePrice`
     per set (no discount if that is not positive), split over the bundle's lines by largest remainder.
3. **Line promotions** on each line's unclaimed units. Among the applicable `EXCLUSIVE`
   promotions the one with the largest discount wins (tie: lower priority number, then older,
   then id). Then every applicable `STACKABLE` promotion applies in priority order to the price
   that is left.
4. **Basket promotions** on the subtotal after line discounts. Minimums are measured on that
   subtotal. At most one `EXCLUSIVE` (largest wins), then every `STACKABLE` in priority order on
   the running amount. Each discount is allocated to lines by largest remainder over what each
   line still has left.
5. **Gifts**, last, in priority order. Conditions use the subtotal after all discounts. The
   gift needs its full quantity in stock (stock net of what the cart itself sells); otherwise it is
   skipped and reported (`GIFT_OUT_OF_STOCK`). The gift stock is shared across promotions.
6. **Output.** Per line the applied promotions with amounts, the basket promotions, the gifts,
   the skipped gifts, the totals and an explanation list. The Indonesian sentences are rendered
   by `src/lib/i18n/promo.ts` from the structured items.

The order promotions are listed in never matters: ranking uses priority, age and id only.

## Worked examples

All amounts in rupiah. These are test cases.

**1. Rounding.** 12.5 percent off 3 units at 99.990: the line is 299.970, 12.5 percent is
37.496,25, rounded to **37.496**. 10 percent of 12.345 is 1.234,5, rounded up to **1.235**.

**2. Exclusive then stackable.** One unit at 100.000. A 20 percent `EXCLUSIVE` (priority 1), a
10 percent `STACKABLE` (priority 2) and a 5.000 per unit `STACKABLE` (priority 3). The exclusive
takes 20.000 (80.000 left); 10 percent of 80.000 is 8.000 (72.000 left); then 5.000. The line
total is **67.000** (discount 33.000).

**3. Largest wins.** A 10 percent and a 20 percent `EXCLUSIVE` promotion on the same line: only the
20 percent applies. Equal amounts: the lower priority number wins, then the older promotion.

**4. Buy 2 get 1.** The cart has 2 units at 100.000 and 1 unit at 40.000. The 3 units form one
set; the cheapest, the 40.000 unit, is free. Discount **40.000**. With 6 units at 100.000 and
`repeatable: false` the discount is 100.000; with `repeatable: true` it is 200.000.

**5. Claimed units.** 3 units at 100.000, a buy 2 get 1 (priority 1) and a 50 percent promotion
(priority 2). The set claims all 3 units, so the 50 percent finds nothing: discount **100.000**.

**6. Bundle.** Bundle of 1 A (100.000) and 2 B (60.000 each) at 180.000. The set is worth
220.000, so the discount is **40.000**, split 18.182 / 21.818 over the A and B lines (largest
remainder keeps the sum exact). A bundle priced at 300.000 gives no discount.

**7. Basket chain.** One unit at 1.000.000. Basket promotions: 5 percent (priority 1) and 10 percent
(priority 2), both `EXCLUSIVE`, and 20.000 `STACKABLE`. The 10 percent wins (100.000); the stackable
takes 20.000 from the 900.000 left. Total **880.000**.

**8. Basket remainder.** Three lines at 10.001, 10.002 and 10.003 and a 1.000 basket discount. The
shares are proportional and add up to exactly 1.000.

**9. Minimum after discounts.** 2 units at 150.000 with 20 percent off give 240.000. A 10.000 basket
promotion with a 250.000 minimum does **not** apply.

**10. Gift.** A gift promotion needing a 300.000 subtotal: 3 units at 100.000 reach it and the
gift is added at price 0 (and a `gift_out` movement is posted). With 10 percent off the subtotal
is 270.000 and no gift is given. If the gift has no stock the sale still completes and the
explanation says the gift is out of stock.

## Conflicts and the simulator

The promotion builder, the conflict warning when saving and the simulator screen for supervisors
come with the supervisor screens (ASSUMPTIONS A46). Until then promotions are created by the seed
(`src/server/seed/promotions.ts`) or by SQL, and parameters are validated when they are loaded: a
promotion with invalid parameters is skipped and logged, never breaking a sale.
