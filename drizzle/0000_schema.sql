CREATE TABLE "anomaly_flags" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"ba_id" uuid NOT NULL,
	"outlet_id" uuid,
	"business_date" date NOT NULL,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"dedupe_key" text NOT NULL,
	"status" text DEFAULT 'BARU' NOT NULL,
	"seen_by" uuid,
	"seen_at" timestamp with time zone,
	"is_dummy" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "anomaly_flags_kind_chk" CHECK ("anomaly_flags"."kind" in ('STOK_BERTAMBAH', 'KLAIM_MELEBIHI_SELISIH', 'TRANSAKSI_BERUNTUN', 'DI_LUAR_JAM', 'SINKRON_TERTUNDA', 'BA_OUTLIER', 'HARI_TIDAK_DITUTUP')),
	CONSTRAINT "anomaly_flags_status_chk" CHECK ("anomaly_flags"."status" in ('BARU', 'DILIHAT', 'ABAIKAN'))
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY NOT NULL,
	"range" text NOT NULL,
	"name" text NOT NULL,
	"channel" text NOT NULL,
	"rrp_idr" bigint,
	"barcode_ean" text,
	"serial_unique" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "products_channel_chk" CHECK ("products"."channel" in ('RETAIL', 'MEDICAL & RETAIL')),
	CONSTRAINT "products_rrp_chk" CHECK ("products"."rrp_idr" is null or "products"."rrp_idr" >= 0)
);
--> statement-breakpoint
CREATE TABLE "login_attempts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"ip" text,
	"succeeded" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recovery_codes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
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
	CONSTRAINT "sessions_expiry_chk" CHECK ("sessions"."expires_at" > "sessions"."created_at")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"email" text,
	"full_name" text NOT NULL,
	"phone" text,
	"role" text NOT NULL,
	"password_hash" text NOT NULL,
	"must_change_password" boolean DEFAULT true NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"totp_secret_enc" text,
	"totp_enabled_at" timestamp with time zone,
	"totp_last_step" bigint,
	"last_login_at" timestamp with time zone,
	"is_dummy" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_username_format_chk" CHECK ("users"."username" ~ '^[a-z0-9._-]{3,32}$'),
	CONSTRAINT "users_email_lower_chk" CHECK ("users"."email" is null or "users"."email" = lower("users"."email")),
	CONSTRAINT "users_role_chk" CHECK ("users"."role" in ('MANAGER', 'SPV', 'BA'))
);
--> statement-breakpoint
CREATE TABLE "kpi_definitions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"series_id" uuid NOT NULL,
	"name" text NOT NULL,
	"metric" text NOT NULL,
	"period" text NOT NULL,
	"product_id" uuid,
	"product_range" text,
	"valid_from" date NOT NULL,
	"valid_to" date,
	"created_by" uuid NOT NULL,
	"is_dummy" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kpi_definitions_metric_chk" CHECK ("kpi_definitions"."metric" in ('unit_terjual', 'unit_terjual_per_sku', 'jumlah_transaksi', 'unit_per_transaksi', 'hari_aktif')),
	CONSTRAINT "kpi_definitions_period_chk" CHECK ("kpi_definitions"."period" in ('DAILY', 'WEEKLY', 'MONTHLY', 'RANGE')),
	CONSTRAINT "kpi_definitions_valid_chk" CHECK ("kpi_definitions"."valid_to" is null or "kpi_definitions"."valid_to" >= "kpi_definitions"."valid_from"),
	CONSTRAINT "kpi_definitions_filter_chk" CHECK (case when "kpi_definitions"."metric" = 'unit_terjual_per_sku'
        then ("kpi_definitions"."product_id" is not null) <> ("kpi_definitions"."product_range" is not null)
        else "kpi_definitions"."product_id" is null and "kpi_definitions"."product_range" is null end)
);
--> statement-breakpoint
CREATE TABLE "targets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"series_id" uuid NOT NULL,
	"scope" text NOT NULL,
	"ba_id" uuid,
	"outlet_id" uuid,
	"value" numeric(12, 2) NOT NULL,
	"weight" integer DEFAULT 1 NOT NULL,
	"cap_pct" integer DEFAULT 100 NOT NULL,
	"proportional" boolean DEFAULT false NOT NULL,
	"range_start" date,
	"range_end" date,
	"valid_from" date NOT NULL,
	"valid_to" date,
	"created_by" uuid NOT NULL,
	"is_dummy" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "targets_scope_chk" CHECK ("targets"."scope" in ('ALL', 'OUTLET', 'BA', 'BA_OUTLET')),
	CONSTRAINT "targets_value_chk" CHECK ("targets"."value" > 0),
	CONSTRAINT "targets_weight_chk" CHECK ("targets"."weight" between 1 and 1000),
	CONSTRAINT "targets_cap_chk" CHECK ("targets"."cap_pct" between 1 and 1000),
	CONSTRAINT "targets_valid_chk" CHECK ("targets"."valid_to" is null or "targets"."valid_to" >= "targets"."valid_from"),
	CONSTRAINT "targets_range_chk" CHECK (("targets"."range_start" is null) = ("targets"."range_end" is null)
        and ("targets"."range_start" is null or "targets"."range_end" >= "targets"."range_start")),
	CONSTRAINT "targets_scope_subject_chk" CHECK (case "targets"."scope"
        when 'ALL' then "targets"."ba_id" is null and "targets"."outlet_id" is null
        when 'BA' then "targets"."ba_id" is not null and "targets"."outlet_id" is null
        when 'OUTLET' then "targets"."ba_id" is null and "targets"."outlet_id" is not null
        when 'BA_OUTLET' then "targets"."ba_id" is not null and "targets"."outlet_id" is not null
        else false end)
);
--> statement-breakpoint
CREATE TABLE "ba_regions" (
	"ba_id" uuid PRIMARY KEY NOT NULL,
	"region_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "outlets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"region_id" uuid NOT NULL,
	"name" text NOT NULL,
	"city" text NOT NULL,
	"opens_at" text,
	"closes_at" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"is_dummy" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "outlets_hours_chk" CHECK (("outlets"."opens_at" is null or "outlets"."opens_at" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
        and ("outlets"."closes_at" is null or "outlets"."closes_at" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
);
--> statement-breakpoint
CREATE TABLE "regions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"is_dummy" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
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
	"reason" text,
	"ip" text,
	"request_id" text
);
--> statement-breakpoint
CREATE TABLE "guardian_report_rows" (
	"id" uuid PRIMARY KEY NOT NULL,
	"report_id" uuid NOT NULL,
	"row_no" integer NOT NULL,
	"raw_outlet" text NOT NULL,
	"raw_product" text NOT NULL,
	"qty" integer NOT NULL,
	"row_date" date,
	"outlet_id" uuid,
	"product_id" uuid,
	CONSTRAINT "guardian_report_rows_qty_chk" CHECK ("guardian_report_rows"."qty" >= 0)
);
--> statement-breakpoint
CREATE TABLE "guardian_reports" (
	"id" uuid PRIMARY KEY NOT NULL,
	"month" text NOT NULL,
	"file_name" text NOT NULL,
	"status" text DEFAULT 'UPLOADED' NOT NULL,
	"grid" jsonb,
	"mapping" jsonb,
	"row_count" integer DEFAULT 0 NOT NULL,
	"uploaded_by" uuid NOT NULL,
	"finalized_at" timestamp with time zone,
	"is_dummy" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guardian_reports_month_chk" CHECK ("guardian_reports"."month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "guardian_reports_status_chk" CHECK ("guardian_reports"."status" in ('UPLOADED', 'MAPPED', 'FINAL', 'REPLACED'))
);
--> statement-breakpoint
CREATE TABLE "import_templates" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"mapping" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "name_aliases" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"alias_norm" text NOT NULL,
	"outlet_id" uuid,
	"product_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "name_aliases_kind_chk" CHECK ("name_aliases"."kind" in ('OUTLET', 'PRODUCT')),
	CONSTRAINT "name_aliases_target_chk" CHECK (("name_aliases"."kind" = 'OUTLET' and "name_aliases"."outlet_id" is not null and "name_aliases"."product_id" is null)
        or ("name_aliases"."kind" = 'PRODUCT' and "name_aliases"."product_id" is not null and "name_aliases"."outlet_id" is null))
);
--> statement-breakpoint
CREATE TABLE "reconciliation_results" (
	"id" uuid PRIMARY KEY NOT NULL,
	"report_id" uuid NOT NULL,
	"month" text NOT NULL,
	"outlet_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"ba_id" uuid,
	"claimed" integer NOT NULL,
	"guardian_qty" integer NOT NULL,
	"verified" integer NOT NULL,
	"diff" integer NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reconciliation_results_status_chk" CHECK ("reconciliation_results"."status" in ('SESUAI', 'MELEBIHI', 'TIDAK_ADA_DI_LAPORAN')),
	CONSTRAINT "reconciliation_results_diff_chk" CHECK ("reconciliation_results"."diff" >= 0 and "reconciliation_results"."verified" >= 0)
);
--> statement-breakpoint
CREATE TABLE "non_working_days" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ba_id" uuid NOT NULL,
	"business_date" date NOT NULL,
	"reason" text NOT NULL,
	"created_by" uuid NOT NULL,
	"is_dummy" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "non_working_days_ba_date_key" UNIQUE("ba_id","business_date")
);
--> statement-breakpoint
CREATE TABLE "sale_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"sale_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"qty" integer NOT NULL,
	"serial" text,
	CONSTRAINT "sale_items_qty_chk" CHECK ("sale_items"."qty" between 1 and 1000)
);
--> statement-breakpoint
CREATE TABLE "sales" (
	"id" uuid PRIMARY KEY NOT NULL,
	"client_uuid" uuid NOT NULL,
	"shift_id" uuid NOT NULL,
	"ba_id" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"business_date" date NOT NULL,
	"server_time" timestamp with time zone DEFAULT now() NOT NULL,
	"client_time" timestamp with time zone,
	"occurred_at" timestamp with time zone NOT NULL,
	"created_by" uuid NOT NULL,
	"voided_at" timestamp with time zone,
	"void_reason" text,
	"voided_by" uuid,
	"corrected_from" uuid,
	"is_dummy" boolean DEFAULT false NOT NULL,
	CONSTRAINT "sales_client_uuid_key" UNIQUE("client_uuid"),
	CONSTRAINT "sales_void_chk" CHECK (("sales"."voided_at" is null and "sales"."void_reason" is null and "sales"."voided_by" is null)
        or ("sales"."voided_at" is not null and "sales"."void_reason" is not null and "sales"."voided_by" is not null))
);
--> statement-breakpoint
CREATE TABLE "shifts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ba_id" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"business_date" date NOT NULL,
	"opened_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"status" text DEFAULT 'OPEN' NOT NULL,
	"client_uuid" uuid,
	"is_dummy" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shifts_ba_date_key" UNIQUE("ba_id","business_date"),
	CONSTRAINT "shifts_outlet_date_key" UNIQUE("outlet_id","business_date"),
	CONSTRAINT "shifts_status_chk" CHECK ("shifts"."status" in ('OPEN', 'CLOSED')),
	CONSTRAINT "shifts_closed_chk" CHECK (("shifts"."status" = 'CLOSED') = ("shifts"."closed_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "stock_counts" (
	"shift_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"product_id" uuid NOT NULL,
	"qty" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_counts_pk" PRIMARY KEY("shift_id","kind","product_id"),
	CONSTRAINT "stock_counts_kind_chk" CHECK ("stock_counts"."kind" in ('BUKA', 'TUTUP')),
	CONSTRAINT "stock_counts_qty_chk" CHECK ("stock_counts"."qty" >= 0)
);
--> statement-breakpoint
ALTER TABLE "anomaly_flags" ADD CONSTRAINT "anomaly_flags_ba_id_users_id_fk" FOREIGN KEY ("ba_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anomaly_flags" ADD CONSTRAINT "anomaly_flags_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anomaly_flags" ADD CONSTRAINT "anomaly_flags_seen_by_users_id_fk" FOREIGN KEY ("seen_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recovery_codes" ADD CONSTRAINT "recovery_codes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kpi_definitions" ADD CONSTRAINT "kpi_definitions_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kpi_definitions" ADD CONSTRAINT "kpi_definitions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "targets" ADD CONSTRAINT "targets_ba_id_users_id_fk" FOREIGN KEY ("ba_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "targets" ADD CONSTRAINT "targets_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "targets" ADD CONSTRAINT "targets_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ba_regions" ADD CONSTRAINT "ba_regions_ba_id_users_id_fk" FOREIGN KEY ("ba_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ba_regions" ADD CONSTRAINT "ba_regions_region_id_regions_id_fk" FOREIGN KEY ("region_id") REFERENCES "public"."regions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outlets" ADD CONSTRAINT "outlets_region_id_regions_id_fk" FOREIGN KEY ("region_id") REFERENCES "public"."regions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_settings" ADD CONSTRAINT "app_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guardian_report_rows" ADD CONSTRAINT "guardian_report_rows_report_id_guardian_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."guardian_reports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guardian_report_rows" ADD CONSTRAINT "guardian_report_rows_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guardian_report_rows" ADD CONSTRAINT "guardian_report_rows_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guardian_reports" ADD CONSTRAINT "guardian_reports_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_templates" ADD CONSTRAINT "import_templates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "name_aliases" ADD CONSTRAINT "name_aliases_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "name_aliases" ADD CONSTRAINT "name_aliases_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "name_aliases" ADD CONSTRAINT "name_aliases_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_results" ADD CONSTRAINT "reconciliation_results_report_id_guardian_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."guardian_reports"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_results" ADD CONSTRAINT "reconciliation_results_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_results" ADD CONSTRAINT "reconciliation_results_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_results" ADD CONSTRAINT "reconciliation_results_ba_id_users_id_fk" FOREIGN KEY ("ba_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "non_working_days" ADD CONSTRAINT "non_working_days_ba_id_users_id_fk" FOREIGN KEY ("ba_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "non_working_days" ADD CONSTRAINT "non_working_days_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_shift_id_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_ba_id_users_id_fk" FOREIGN KEY ("ba_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_voided_by_users_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_corrected_from_fk" FOREIGN KEY ("corrected_from") REFERENCES "public"."sales"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_ba_id_users_id_fk" FOREIGN KEY ("ba_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_shift_id_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "anomaly_flags_dedupe_key" ON "anomaly_flags" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "anomaly_flags_status_idx" ON "anomaly_flags" USING btree ("status","business_date" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "anomaly_flags_ba_idx" ON "anomaly_flags" USING btree ("ba_id","business_date" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "products_name_key" ON "products" USING btree (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "products_barcode_key" ON "products" USING btree ("barcode_ean") WHERE "products"."barcode_ean" is not null;--> statement-breakpoint
CREATE INDEX "products_range_idx" ON "products" USING btree ("range");--> statement-breakpoint
CREATE INDEX "login_attempts_username_idx" ON "login_attempts" USING btree ("username","created_at");--> statement-breakpoint
CREATE INDEX "login_attempts_ip_idx" ON "login_attempts" USING btree ("ip","created_at");--> statement-breakpoint
CREATE INDEX "recovery_codes_user_idx" ON "recovery_codes" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "users_username_key" ON "users" USING btree ("username");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_key" ON "users" USING btree ("email") WHERE "users"."email" is not null;--> statement-breakpoint
CREATE INDEX "users_role_idx" ON "users" USING btree ("role");--> statement-breakpoint
CREATE INDEX "kpi_definitions_series_idx" ON "kpi_definitions" USING btree ("series_id","valid_from");--> statement-breakpoint
CREATE UNIQUE INDEX "kpi_definitions_open_key" ON "kpi_definitions" USING btree ("series_id") WHERE "kpi_definitions"."valid_to" is null;--> statement-breakpoint
CREATE INDEX "targets_series_idx" ON "targets" USING btree ("series_id","valid_from");--> statement-breakpoint
CREATE INDEX "targets_ba_idx" ON "targets" USING btree ("ba_id");--> statement-breakpoint
CREATE INDEX "targets_outlet_idx" ON "targets" USING btree ("outlet_id");--> statement-breakpoint
CREATE INDEX "ba_regions_region_idx" ON "ba_regions" USING btree ("region_id");--> statement-breakpoint
CREATE UNIQUE INDEX "outlets_name_key" ON "outlets" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "outlets_region_idx" ON "outlets" USING btree ("region_id");--> statement-breakpoint
CREATE UNIQUE INDEX "regions_name_key" ON "regions" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "audit_log_at_idx" ON "audit_log" USING btree ("at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_log_entity_idx" ON "audit_log" USING btree ("entity_type","entity_id","at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_log_actor_idx" ON "audit_log" USING btree ("actor_user_id","at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "guardian_report_rows_report_idx" ON "guardian_report_rows" USING btree ("report_id");--> statement-breakpoint
CREATE INDEX "guardian_reports_month_idx" ON "guardian_reports" USING btree ("month","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "import_templates_name_key" ON "import_templates" USING btree (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "name_aliases_key" ON "name_aliases" USING btree ("kind","alias_norm");--> statement-breakpoint
CREATE UNIQUE INDEX "reconciliation_results_key" ON "reconciliation_results" USING btree ("report_id","outlet_id","product_id",coalesce("ba_id", '00000000-0000-0000-0000-000000000000'::uuid));--> statement-breakpoint
CREATE INDEX "reconciliation_results_month_idx" ON "reconciliation_results" USING btree ("month");--> statement-breakpoint
CREATE INDEX "reconciliation_results_ba_idx" ON "reconciliation_results" USING btree ("ba_id","month");--> statement-breakpoint
CREATE INDEX "non_working_days_date_idx" ON "non_working_days" USING btree ("business_date");--> statement-breakpoint
CREATE INDEX "sale_items_sale_idx" ON "sale_items" USING btree ("sale_id");--> statement-breakpoint
CREATE INDEX "sale_items_product_idx" ON "sale_items" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "sales_date_idx" ON "sales" USING btree ("business_date");--> statement-breakpoint
CREATE INDEX "sales_ba_date_idx" ON "sales" USING btree ("ba_id","business_date");--> statement-breakpoint
CREATE INDEX "sales_outlet_date_idx" ON "sales" USING btree ("outlet_id","business_date");--> statement-breakpoint
CREATE INDEX "sales_shift_idx" ON "sales" USING btree ("shift_id");--> statement-breakpoint
CREATE INDEX "sales_occurred_idx" ON "sales" USING btree ("occurred_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "shifts_client_uuid_key" ON "shifts" USING btree ("client_uuid") WHERE "shifts"."client_uuid" is not null;--> statement-breakpoint
CREATE INDEX "shifts_date_idx" ON "shifts" USING btree ("business_date");--> statement-breakpoint
CREATE INDEX "shifts_open_idx" ON "shifts" USING btree ("business_date") WHERE "shifts"."status" = 'OPEN';--> statement-breakpoint
CREATE INDEX "stock_counts_product_idx" ON "stock_counts" USING btree ("product_id");