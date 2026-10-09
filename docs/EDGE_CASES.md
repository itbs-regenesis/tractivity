# Edge cases tracker

Source: section 18 of `docs/SPEC.md`. Each item needs a test or a documented decision. A row is
only marked **done** when the test exists and passes (or the decision is written in ASSUMPTIONS
or an ADR). Update this table in every phase report.

Status: `open` (not reached yet), `partial` (some layers covered), `done`.

| # | Edge case | Owner phase | Planned coverage | Status |
|---|---|---|---|---|
| 1 | Price or promotion changes while the cart is open or while an offline sale is queued | 3, 7 | `PRICE_CHANGED` 409 flow and test (3); queued sale lands as "Perlu dicek" (7) | open |
| 2 | A promotion expires between preview and save | 3 | Server re-prices at save time; integration test with a clock set past `ends_at` | open |
| 3 | Same sale submitted twice (double tap, retry, replay after offline) | 3, 7 | Unique `(created_by, client_uuid)` replay test (3); Playwright duplicate send (7) | open |
| 4 | Last unit race between two BAs; selling a SKU just adjusted down | 1, 3 | Real concurrent transactions test (1); sale after adjustment test (3) | partial (race test done in Phase 1; sale after an adjustment comes in Phase 3) |
| 5 | BA switches outlet with a non empty cart | 3 | Decision to document: cart is cleared after a confirmation that states the consequence | open |
| 6 | Open session from yesterday; day change at midnight during use | 2, 3 | Lazy session end by Asia/Jakarta business day (2); UI re-prompt test around midnight (3) | partial: lazy rule and race tested in Phase 2 |
| 7 | Product or outlet deactivated while referenced by open requests or cart | 2, 3, 4 | Cart and request validation re-check `is_active` on the server; tests per flow | partial: product and outlet deactivation hides them from pickers (2) |
| 8 | Returning more than sold; returning a voided sale; voiding a sale that has returns | 4 | Service level validation and tests for each rejection | open |
| 9 | Void of a sale that used a gift whose SKU stock was later adjusted | 3, 4 | Void reverses `gift_out` with a positive `void_sale` movement; ledger property test includes it | partial (ledger property test covers gift_out and void_sale; the sale flow comes in Phase 3) |
| 10 | Restock received quantity differs from approved; request cancelled after approval | 4 | Difference recorded and visible to spv; cancel path test | open |
| 11 | Adjustment delta computed against a balance that changed between request and approval | 4 | Delta computed at approval time and shown to spv; test with an intervening sale | open |
| 12 | Percent promotions producing fractional rupiah; basket remainder allocation | 3 | `round_half_up` and largest remainder unit and property tests (`fast-check`) | partial (rounding, percent and largest remainder proven in Phase 1; promo specific cases in Phase 3) |
| 13 | User deactivated with queued offline sales on their device | 2, 7 | Server rejects with a clear code; outbox shows "Perlu dicek" and never silently drops | partial: deactivated users are refused at sign in and revoked (2) |
| 14 | Clock skew on a BA phone (`occurred_at` window) | 3, 7 | Server accepts only `[now - 48h, now]` for BA; test at both edges; outbox test with skewed clock | open |
| 15 | Very long names, large font settings, 320 px screens, slow 3G | every UI phase, 8 | Each phase's e2e includes a 320 px project; Lighthouse on throttled 4G and a slow 3G smoke in Phase 8 | partial (both shells verified at 320 px since Phase 0; large font sizes and later screens still open) |
| 16 | Export with more than 100 thousand rows | 6 | Streamed XLSX and CSV, bounded memory test on the load dataset | open |
| 17 | Indonesian number and date formats and Asia/Jakarta everywhere | 1, all | Shared formatting and date libraries (1); month boundary tests (1, 5); lint rule against ad hoc formatting | partial (format and date libraries, month boundary tests and a guard rule done; screens in later phases) |
