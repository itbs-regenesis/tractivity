-- Documentation inside the database. Visible with \d+ in psql and in schema browsers.

COMMENT ON TABLE "users" IS 'Staff accounts: Beauty Advisors (sales) and supervisors (spv, who also administer). No end customer data.';--> statement-breakpoint
COMMENT ON COLUMN "users"."role" IS 'sales | spv. Authorization is enforced on the server, never only in the UI.';--> statement-breakpoint
COMMENT ON COLUMN "users"."password_hash" IS 'argon2id hash. Never logged, never returned by the API.';--> statement-breakpoint
COMMENT ON TABLE "sessions" IS 'Signed in devices. Only the SHA-256 of the opaque token is stored.';--> statement-breakpoint
COMMENT ON COLUMN "sessions"."token_hash" IS 'SHA-256 of the session token. The token itself exists only in the cookie.';--> statement-breakpoint

COMMENT ON TABLE "outlets" IS 'Guardian outlets. Stock belongs to the outlet, not to the BA who happens to work there.';--> statement-breakpoint
COMMENT ON COLUMN "outlets"."code" IS 'Short unique code, used in receipt numbers (e.g. GRD-PIK).';--> statement-breakpoint
COMMENT ON COLUMN "outlets"."stock_initialized_at" IS 'Set once when the opening stock wizard is confirmed. NULL means the outlet is not initialized.';--> statement-breakpoint
COMMENT ON TABLE "outlet_sessions" IS 'Which outlet a BA works at, and since when. A session from a previous business day counts as ended (lazy rule, no cron).';--> statement-breakpoint
COMMENT ON INDEX "outlet_sessions_one_open_per_user_idx" IS 'At most one open session per user: choosing an outlet ends the previous one.';--> statement-breakpoint
COMMENT ON TABLE "receipt_counters" IS 'Per outlet per business day receipt sequence, incremented in the same transaction as the sale. Gaps are acceptable, duplicates are not.';--> statement-breakpoint

COMMENT ON TABLE "products" IS 'The 31 SKUs. Deactivated products stay in history but cannot be sold.';--> statement-breakpoint
COMMENT ON COLUMN "products"."base_price" IS 'Integer rupiah. An active outlet_prices row overrides it at that outlet.';--> statement-breakpoint
COMMENT ON TABLE "outlet_prices" IS 'Per outlet price override with an effective range. Ranges never overlap (exclusion constraint outlet_prices_no_overlap).';--> statement-breakpoint

COMMENT ON TABLE "promotions" IS 'Promotion definitions, created by spv only. Resolved by the pure engine in src/domain/promo, identically on server and client.';--> statement-breakpoint
COMMENT ON COLUMN "promotions"."params" IS 'Type specific parameters, validated by a Zod discriminated union in the application.';--> statement-breakpoint
COMMENT ON COLUMN "promotions"."days_of_week" IS 'ISO weekdays, 1 = Monday to 7 = Sunday. NULL means every day.';--> statement-breakpoint
COMMENT ON COLUMN "promotions"."priority" IS 'Lower runs first.';--> statement-breakpoint
COMMENT ON TABLE "promotion_outlets" IS 'Outlets a promotion applies to when promotions.all_outlets is false.';--> statement-breakpoint
COMMENT ON TABLE "promotion_products" IS 'Eligible, reward and bundle SKUs of a promotion.';--> statement-breakpoint

COMMENT ON TABLE "sales_orders" IS 'A consumer sale recorded by a BA at the counter. Immutable except completed -> voided (trigger sales_orders_immutable). Payment happens at the Guardian cashier, not here.';--> statement-breakpoint
COMMENT ON COLUMN "sales_orders"."client_uuid" IS 'Idempotency key generated on the device. UNIQUE (created_by, client_uuid): a retry returns the original sale.';--> statement-breakpoint
COMMENT ON COLUMN "sales_orders"."occurred_at" IS 'When the BA made the sale (device clock, accepted within 48 hours). created_at is the authoritative server time.';--> statement-breakpoint
COMMENT ON COLUMN "sales_orders"."business_date" IS 'Asia/Jakarta business day of occurred_at. All reporting groups by this.';--> statement-breakpoint
COMMENT ON TABLE "sales_order_lines" IS 'Sale lines with snapshots of SKU, name and price. Append only.';--> statement-breakpoint
COMMENT ON COLUMN "sales_order_lines"."basket_discount_alloc" IS 'This line''s share of basket level discounts, by the largest remainder method so shares sum exactly.';--> statement-breakpoint
COMMENT ON TABLE "order_promotions" IS 'Flat per promotion amounts per sale for analytics. Append only.';--> statement-breakpoint

COMMENT ON TABLE "stock_movements" IS 'THE LEDGER. Append only: rows are never updated or deleted, corrections are new rows. App role has INSERT and SELECT only; triggers raise on any change.';--> statement-breakpoint
COMMENT ON COLUMN "stock_movements"."qty_delta" IS 'Signed, never zero. The sign must fit the type (stock_movements_direction_chk).';--> statement-breakpoint
COMMENT ON COLUMN "stock_movements"."ref_id" IS 'The sale, request or outlet this movement belongs to, depending on ref_type.';--> statement-breakpoint
COMMENT ON TABLE "stock_balances" IS 'Projection of stock_movements per outlet and product. Updated in the same transaction as the movement under SELECT FOR UPDATE. Invariant: qty_on_hand = SUM(qty_delta); pnpm db:reconcile checks it.';--> statement-breakpoint
COMMENT ON COLUMN "stock_balances"."qty_on_hand" IS 'Never negative: CHECK constraint is the safety net behind the service level STOCK_INSUFFICIENT error.';--> statement-breakpoint
COMMENT ON TABLE "stock_opening_counts" IS 'Counted quantity per SKU at initialization, including explicit zeros (no zero movement). The primary key makes opening a SKU at an outlet a one time action.';--> statement-breakpoint

COMMENT ON TABLE "stock_requests" IS 'Restock, adjustment, late void and return requests. Created by BA or spv; approved or rejected by spv.';--> statement-breakpoint
COMMENT ON TABLE "stock_request_items" IS 'Lines of a request. Restock uses requested/approved/received qty; adjustment uses counted_qty; return uses the original order line, condition and refund_amount.';--> statement-breakpoint
COMMENT ON COLUMN "stock_request_items"."refund_amount" IS 'Return only: refund for the approved units (net price actually paid). Reduces net revenue in the month the return is approved.';--> statement-breakpoint

COMMENT ON TABLE "sales_targets" IS 'Monthly revenue and quantity target per BA. Targets belong to the BA; stock belongs to the outlet.';--> statement-breakpoint
COMMENT ON TABLE "sales_target_items" IS 'Optional per SKU targets within a monthly target.';--> statement-breakpoint

COMMENT ON TABLE "notifications" IS 'In app inbox.';--> statement-breakpoint
COMMENT ON TABLE "push_subscriptions" IS 'Web Push subscriptions per device. Payloads carry short generic text only.';--> statement-breakpoint
COMMENT ON TABLE "audit_log" IS 'Who did what and when. Append only like the ledger. at serves as the creation time.';--> statement-breakpoint
COMMENT ON TABLE "app_settings" IS 'Operator settings with defaults from migration 0004.';
