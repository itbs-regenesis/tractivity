CREATE TABLE "outlet_prices" (
	"id" uuid PRIMARY KEY NOT NULL,
	"outlet_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"price" bigint NOT NULL,
	"valid_from" timestamp with time zone NOT NULL,
	"valid_to" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "outlet_prices_price_chk" CHECK ("outlet_prices"."price" >= 0),
	CONSTRAINT "outlet_prices_range_chk" CHECK ("outlet_prices"."valid_to" is null or "outlet_prices"."valid_to" > "outlet_prices"."valid_from")
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY NOT NULL,
	"sku_code" text NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"variant_size" text,
	"barcode" text,
	"base_price" bigint NOT NULL,
	"image_url" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "products_sku_code_key" UNIQUE("sku_code"),
	CONSTRAINT "products_barcode_key" UNIQUE("barcode"),
	CONSTRAINT "products_base_price_chk" CHECK ("products"."base_price" >= 0),
	CONSTRAINT "products_barcode_format_chk" CHECK ("products"."barcode" is null or "products"."barcode" ~ '^[0-9]{8,14}$')
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"user_agent" text,
	"ip" text,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_hash_key" UNIQUE("token_hash"),
	CONSTRAINT "sessions_expiry_chk" CHECK ("sessions"."expires_at" > "sessions"."created_at")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"full_name" text NOT NULL,
	"phone" text,
	"role" text NOT NULL,
	"password_hash" text NOT NULL,
	"must_change_password" boolean DEFAULT true NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_username_key" UNIQUE("username"),
	CONSTRAINT "users_username_format_chk" CHECK ("users"."username" ~ '^[a-z0-9._-]{3,32}$'),
	CONSTRAINT "users_role_chk" CHECK ("users"."role" in ('sales', 'spv'))
);
--> statement-breakpoint
CREATE TABLE "outlet_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "outlet_sessions_order_chk" CHECK ("outlet_sessions"."ended_at" is null or "outlet_sessions"."ended_at" >= "outlet_sessions"."started_at")
);
--> statement-breakpoint
CREATE TABLE "outlets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"city" text NOT NULL,
	"address" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"stock_initialized_at" timestamp with time zone,
	"initialized_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "outlets_code_key" UNIQUE("code"),
	CONSTRAINT "outlets_code_format_chk" CHECK ("outlets"."code" ~ '^[A-Z0-9][A-Z0-9-]{1,19}$'),
	CONSTRAINT "outlets_initialization_pair_chk" CHECK (("outlets"."stock_initialized_at" is null) = ("outlets"."initialized_by" is null))
);
--> statement-breakpoint
CREATE TABLE "receipt_counters" (
	"outlet_id" uuid NOT NULL,
	"business_date" date NOT NULL,
	"last_seq" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "receipt_counters_pkey" PRIMARY KEY("outlet_id","business_date"),
	CONSTRAINT "receipt_counters_seq_chk" CHECK ("receipt_counters"."last_seq" >= 0)
);
--> statement-breakpoint
CREATE TABLE "app_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_user_id" uuid,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text,
	"before" jsonb,
	"after" jsonb,
	"ip" text,
	"request_id" text
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notifications_data_chk" CHECK (jsonb_typeof("notifications"."data") = 'object')
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_subscriptions_endpoint_key" UNIQUE("endpoint")
);
--> statement-breakpoint
CREATE TABLE "promotion_outlets" (
	"promotion_id" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "promotion_outlets_pkey" PRIMARY KEY("promotion_id","outlet_id")
);
--> statement-breakpoint
CREATE TABLE "promotion_products" (
	"promotion_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"role" text NOT NULL,
	"qty" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "promotion_products_pkey" PRIMARY KEY("promotion_id","product_id","role"),
	CONSTRAINT "promotion_products_role_chk" CHECK ("promotion_products"."role" in ('eligible', 'reward', 'bundle_item')),
	CONSTRAINT "promotion_products_qty_chk" CHECK ("promotion_products"."qty" is null or "promotion_products"."qty" > 0)
);
--> statement-breakpoint
CREATE TABLE "promotions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"type" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"params" jsonb NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"days_of_week" smallint[],
	"all_outlets" boolean DEFAULT true NOT NULL,
	"priority" integer DEFAULT 100 NOT NULL,
	"stacking_mode" text DEFAULT 'EXCLUSIVE' NOT NULL,
	"max_total_uses" integer,
	"uses_count" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "promotions_type_chk" CHECK ("promotions"."type" in ('PERCENT_OFF', 'AMOUNT_OFF_PER_UNIT', 'FIXED_UNIT_PRICE', 'TIERED_QTY', 'BUY_X_GET_Y', 'BUNDLE_PRICE', 'BASKET_PERCENT', 'BASKET_AMOUNT', 'GIFT_WITH_PURCHASE')),
	CONSTRAINT "promotions_status_chk" CHECK ("promotions"."status" in ('draft', 'active', 'paused', 'expired')),
	CONSTRAINT "promotions_stacking_chk" CHECK ("promotions"."stacking_mode" in ('EXCLUSIVE', 'STACKABLE')),
	CONSTRAINT "promotions_params_object_chk" CHECK (jsonb_typeof("promotions"."params") = 'object'),
	CONSTRAINT "promotions_period_chk" CHECK ("promotions"."ends_at" > "promotions"."starts_at"),
	CONSTRAINT "promotions_days_chk" CHECK ("promotions"."days_of_week" is null or (cardinality("promotions"."days_of_week") > 0 and "promotions"."days_of_week" <@ ARRAY[1,2,3,4,5,6,7]::smallint[])),
	CONSTRAINT "promotions_uses_chk" CHECK ("promotions"."uses_count" >= 0 and ("promotions"."max_total_uses" is null or ("promotions"."max_total_uses" > 0 and "promotions"."uses_count" <= "promotions"."max_total_uses")))
);
--> statement-breakpoint
CREATE TABLE "stock_request_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"request_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"requested_qty" integer,
	"approved_qty" integer,
	"received_qty" integer,
	"counted_qty" integer,
	"reason_code" text,
	"order_id" uuid,
	"order_line_id" uuid,
	"condition" text,
	"refund_amount" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_request_items_unique_key" UNIQUE NULLS NOT DISTINCT("request_id","product_id","order_line_id"),
	CONSTRAINT "stock_request_items_qty_chk" CHECK (("stock_request_items"."requested_qty" is null or "stock_request_items"."requested_qty" > 0)
        and ("stock_request_items"."approved_qty" is null or "stock_request_items"."approved_qty" >= 0)
        and ("stock_request_items"."received_qty" is null or "stock_request_items"."received_qty" >= 0)
        and ("stock_request_items"."counted_qty" is null or "stock_request_items"."counted_qty" >= 0)),
	CONSTRAINT "stock_request_items_reason_chk" CHECK ("stock_request_items"."reason_code" is null or "stock_request_items"."reason_code" in ('rusak', 'kedaluwarsa', 'hilang', 'salah hitung', 'lainnya')),
	CONSTRAINT "stock_request_items_condition_chk" CHECK ("stock_request_items"."condition" is null or "stock_request_items"."condition" in ('resalable', 'damaged')),
	CONSTRAINT "stock_request_items_refund_chk" CHECK ("stock_request_items"."refund_amount" is null or "stock_request_items"."refund_amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "stock_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"outlet_id" uuid NOT NULL,
	"requested_by" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"note" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"received_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_requests_type_chk" CHECK ("stock_requests"."type" in ('restock', 'adjustment', 'void', 'return')),
	CONSTRAINT "stock_requests_status_chk" CHECK ("stock_requests"."status" in ('pending', 'approved', 'rejected', 'received', 'cancelled')),
	CONSTRAINT "stock_requests_decision_chk" CHECK ("stock_requests"."status" not in ('approved', 'rejected', 'received') or ("stock_requests"."decided_by" is not null and "stock_requests"."decided_at" is not null)),
	CONSTRAINT "stock_requests_received_chk" CHECK (("stock_requests"."status" = 'received') = ("stock_requests"."received_at" is not null)),
	CONSTRAINT "stock_requests_rejection_chk" CHECK ("stock_requests"."status" <> 'rejected' or ("stock_requests"."decision_note" is not null and length(trim("stock_requests"."decision_note")) > 0))
);
--> statement-breakpoint
CREATE TABLE "order_promotions" (
	"order_id" uuid NOT NULL,
	"promotion_id" uuid NOT NULL,
	"scope" text NOT NULL,
	"amount" bigint NOT NULL,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_promotions_pkey" PRIMARY KEY("order_id","promotion_id","scope"),
	CONSTRAINT "order_promotions_scope_chk" CHECK ("order_promotions"."scope" in ('line', 'basket', 'gift')),
	CONSTRAINT "order_promotions_amount_chk" CHECK ("order_promotions"."amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sales_order_lines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"order_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"sku_code_snapshot" text NOT NULL,
	"product_name_snapshot" text NOT NULL,
	"qty" integer NOT NULL,
	"unit_price" bigint NOT NULL,
	"line_subtotal" bigint NOT NULL,
	"line_discount" bigint DEFAULT 0 NOT NULL,
	"basket_discount_alloc" bigint DEFAULT 0 NOT NULL,
	"line_total" bigint NOT NULL,
	"applied_promotions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_gift" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_order_lines_qty_chk" CHECK ("sales_order_lines"."qty" > 0),
	CONSTRAINT "sales_order_lines_amounts_chk" CHECK ("sales_order_lines"."unit_price" >= 0
        and "sales_order_lines"."line_subtotal" = "sales_order_lines"."unit_price" * "sales_order_lines"."qty"
        and "sales_order_lines"."line_discount" >= 0 and "sales_order_lines"."basket_discount_alloc" >= 0
        and "sales_order_lines"."line_discount" + "sales_order_lines"."basket_discount_alloc" <= "sales_order_lines"."line_subtotal"
        and "sales_order_lines"."line_total" = "sales_order_lines"."line_subtotal" - "sales_order_lines"."line_discount" - "sales_order_lines"."basket_discount_alloc"),
	CONSTRAINT "sales_order_lines_gift_chk" CHECK ("sales_order_lines"."is_gift" = false or "sales_order_lines"."unit_price" = 0),
	CONSTRAINT "sales_order_lines_promotions_chk" CHECK (jsonb_typeof("sales_order_lines"."applied_promotions") = 'array')
);
--> statement-breakpoint
CREATE TABLE "sales_orders" (
	"id" uuid PRIMARY KEY NOT NULL,
	"receipt_no" text NOT NULL,
	"client_uuid" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"business_date" date NOT NULL,
	"status" text DEFAULT 'completed' NOT NULL,
	"gross_subtotal" bigint NOT NULL,
	"discount_total" bigint NOT NULL,
	"grand_total" bigint NOT NULL,
	"note" text,
	"is_backdated" boolean DEFAULT false NOT NULL,
	"backdated_reason" text,
	"voided_at" timestamp with time zone,
	"voided_by" uuid,
	"void_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_orders_receipt_no_key" UNIQUE("receipt_no"),
	CONSTRAINT "sales_orders_client_uuid_key" UNIQUE("created_by","client_uuid"),
	CONSTRAINT "sales_orders_status_chk" CHECK ("sales_orders"."status" in ('completed', 'voided')),
	CONSTRAINT "sales_orders_amounts_chk" CHECK ("sales_orders"."gross_subtotal" >= 0 and "sales_orders"."discount_total" >= 0 and "sales_orders"."discount_total" <= "sales_orders"."gross_subtotal" and "sales_orders"."grand_total" = "sales_orders"."gross_subtotal" - "sales_orders"."discount_total"),
	CONSTRAINT "sales_orders_void_chk" CHECK (("sales_orders"."status" = 'voided') = ("sales_orders"."voided_at" is not null and "sales_orders"."voided_by" is not null and "sales_orders"."void_reason" is not null)
        and ("sales_orders"."status" = 'voided' or ("sales_orders"."voided_at" is null and "sales_orders"."voided_by" is null and "sales_orders"."void_reason" is null))),
	CONSTRAINT "sales_orders_backdated_chk" CHECK ("sales_orders"."is_backdated" = false or ("sales_orders"."backdated_reason" is not null and length(trim("sales_orders"."backdated_reason")) > 0))
);
--> statement-breakpoint
CREATE TABLE "stock_balances" (
	"outlet_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"qty_on_hand" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_balances_pkey" PRIMARY KEY("outlet_id","product_id"),
	CONSTRAINT "stock_balances_nonnegative_chk" CHECK ("stock_balances"."qty_on_hand" >= 0)
);
--> statement-breakpoint
CREATE TABLE "stock_movements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"outlet_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"type" text NOT NULL,
	"qty_delta" integer NOT NULL,
	"ref_type" text NOT NULL,
	"ref_id" uuid,
	"reason" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_movements_type_chk" CHECK ("stock_movements"."type" in ('opening', 'sale', 'void_sale', 'return_in', 'restock_in', 'adjustment', 'gift_out')),
	CONSTRAINT "stock_movements_ref_type_chk" CHECK ("stock_movements"."ref_type" in ('sales_order', 'stock_request', 'opening', 'direct_entry')),
	CONSTRAINT "stock_movements_nonzero_chk" CHECK ("stock_movements"."qty_delta" <> 0),
	CONSTRAINT "stock_movements_direction_chk" CHECK (("stock_movements"."type" in ('opening', 'void_sale', 'return_in', 'restock_in') and "stock_movements"."qty_delta" > 0)
        or ("stock_movements"."type" in ('sale', 'gift_out') and "stock_movements"."qty_delta" < 0)
        or "stock_movements"."type" = 'adjustment'),
	CONSTRAINT "stock_movements_adjustment_reason_chk" CHECK ("stock_movements"."type" <> 'adjustment' or ("stock_movements"."reason" is not null and length(trim("stock_movements"."reason")) > 0))
);
--> statement-breakpoint
CREATE TABLE "stock_opening_counts" (
	"outlet_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"counted_qty" integer NOT NULL,
	"counted_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_opening_counts_pkey" PRIMARY KEY("outlet_id","product_id"),
	CONSTRAINT "stock_opening_counts_qty_chk" CHECK ("stock_opening_counts"."counted_qty" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sales_target_items" (
	"target_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"qty_target" integer NOT NULL,
	"revenue_target" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_target_items_pkey" PRIMARY KEY("target_id","product_id"),
	CONSTRAINT "sales_target_items_amounts_chk" CHECK ("sales_target_items"."qty_target" >= 0 and ("sales_target_items"."revenue_target" is null or "sales_target_items"."revenue_target" >= 0))
);
--> statement-breakpoint
CREATE TABLE "sales_targets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"year_month" char(7) NOT NULL,
	"revenue_target" bigint NOT NULL,
	"qty_target" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_targets_user_month_key" UNIQUE("user_id","year_month"),
	CONSTRAINT "sales_targets_month_chk" CHECK ("sales_targets"."year_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "sales_targets_amounts_chk" CHECK ("sales_targets"."revenue_target" >= 0 and "sales_targets"."qty_target" >= 0)
);
--> statement-breakpoint
ALTER TABLE "outlet_prices" ADD CONSTRAINT "outlet_prices_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outlet_prices" ADD CONSTRAINT "outlet_prices_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outlet_sessions" ADD CONSTRAINT "outlet_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outlet_sessions" ADD CONSTRAINT "outlet_sessions_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outlets" ADD CONSTRAINT "outlets_initialized_by_users_id_fk" FOREIGN KEY ("initialized_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_counters" ADD CONSTRAINT "receipt_counters_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_settings" ADD CONSTRAINT "app_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotion_outlets" ADD CONSTRAINT "promotion_outlets_promotion_id_promotions_id_fk" FOREIGN KEY ("promotion_id") REFERENCES "public"."promotions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotion_outlets" ADD CONSTRAINT "promotion_outlets_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotion_products" ADD CONSTRAINT "promotion_products_promotion_id_promotions_id_fk" FOREIGN KEY ("promotion_id") REFERENCES "public"."promotions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotion_products" ADD CONSTRAINT "promotion_products_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_request_items" ADD CONSTRAINT "stock_request_items_request_id_stock_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."stock_requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_request_items" ADD CONSTRAINT "stock_request_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_request_items" ADD CONSTRAINT "stock_request_items_order_id_sales_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."sales_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_request_items" ADD CONSTRAINT "stock_request_items_order_line_id_sales_order_lines_id_fk" FOREIGN KEY ("order_line_id") REFERENCES "public"."sales_order_lines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_requests" ADD CONSTRAINT "stock_requests_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_requests" ADD CONSTRAINT "stock_requests_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_requests" ADD CONSTRAINT "stock_requests_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_promotions" ADD CONSTRAINT "order_promotions_order_id_sales_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."sales_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_promotions" ADD CONSTRAINT "order_promotions_promotion_id_promotions_id_fk" FOREIGN KEY ("promotion_id") REFERENCES "public"."promotions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_order_lines" ADD CONSTRAINT "sales_order_lines_order_id_sales_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."sales_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_order_lines" ADD CONSTRAINT "sales_order_lines_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_voided_by_users_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_balances" ADD CONSTRAINT "stock_balances_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_balances" ADD CONSTRAINT "stock_balances_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_opening_counts" ADD CONSTRAINT "stock_opening_counts_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_opening_counts" ADD CONSTRAINT "stock_opening_counts_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_opening_counts" ADD CONSTRAINT "stock_opening_counts_counted_by_users_id_fk" FOREIGN KEY ("counted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_target_items" ADD CONSTRAINT "sales_target_items_target_id_sales_targets_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."sales_targets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_target_items" ADD CONSTRAINT "sales_target_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_targets" ADD CONSTRAINT "sales_targets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "outlet_prices_lookup_idx" ON "outlet_prices" USING btree ("outlet_id","product_id","valid_from");--> statement-breakpoint
CREATE INDEX "outlet_prices_product_idx" ON "outlet_prices" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "products_category_idx" ON "products" USING btree ("category","sort_order");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "outlet_sessions_user_started_idx" ON "outlet_sessions" USING btree ("user_id","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "outlet_sessions_outlet_idx" ON "outlet_sessions" USING btree ("outlet_id");--> statement-breakpoint
CREATE UNIQUE INDEX "outlet_sessions_one_open_per_user_idx" ON "outlet_sessions" USING btree ("user_id") WHERE "outlet_sessions"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "audit_log_at_idx" ON "audit_log" USING btree ("at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_log_entity_idx" ON "audit_log" USING btree ("entity_type","entity_id","at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_log_actor_idx" ON "audit_log" USING btree ("actor_user_id","at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "notifications_user_created_idx" ON "notifications" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "notifications_unread_idx" ON "notifications" USING btree ("user_id","created_at" DESC NULLS LAST) WHERE "notifications"."read_at" is null;--> statement-breakpoint
CREATE INDEX "push_subscriptions_user_idx" ON "push_subscriptions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "promotion_outlets_outlet_idx" ON "promotion_outlets" USING btree ("outlet_id");--> statement-breakpoint
CREATE INDEX "promotion_products_product_idx" ON "promotion_products" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "promotions_active_idx" ON "promotions" USING btree ("status","starts_at","ends_at");--> statement-breakpoint
CREATE INDEX "stock_request_items_request_idx" ON "stock_request_items" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "stock_request_items_order_line_idx" ON "stock_request_items" USING btree ("order_line_id");--> statement-breakpoint
CREATE INDEX "stock_requests_status_idx" ON "stock_requests" USING btree ("status","type","created_at");--> statement-breakpoint
CREATE INDEX "stock_requests_requester_idx" ON "stock_requests" USING btree ("requested_by","created_at");--> statement-breakpoint
CREATE INDEX "stock_requests_outlet_idx" ON "stock_requests" USING btree ("outlet_id","created_at");--> statement-breakpoint
CREATE INDEX "order_promotions_promotion_idx" ON "order_promotions" USING btree ("promotion_id");--> statement-breakpoint
CREATE INDEX "sales_order_lines_order_idx" ON "sales_order_lines" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "sales_order_lines_product_idx" ON "sales_order_lines" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "sales_orders_outlet_date_idx" ON "sales_orders" USING btree ("outlet_id","business_date");--> statement-breakpoint
CREATE INDEX "sales_orders_user_date_idx" ON "sales_orders" USING btree ("created_by","business_date");--> statement-breakpoint
CREATE INDEX "sales_orders_date_idx" ON "sales_orders" USING btree ("business_date");--> statement-breakpoint
CREATE INDEX "stock_balances_product_idx" ON "stock_balances" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "stock_movements_position_idx" ON "stock_movements" USING btree ("outlet_id","product_id","created_at");--> statement-breakpoint
CREATE INDEX "stock_movements_ref_idx" ON "stock_movements" USING btree ("ref_type","ref_id");--> statement-breakpoint
CREATE INDEX "stock_movements_created_idx" ON "stock_movements" USING btree ("created_at");