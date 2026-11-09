CREATE TABLE "sale_customers" (
	"sale_id" uuid PRIMARY KEY NOT NULL,
	"declined" boolean DEFAULT false NOT NULL,
	"name" text,
	"phone" text,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sale_customers_shape_chk" CHECK (("sale_customers"."declined" and "sale_customers"."name" is null and "sale_customers"."phone" is null)
        or (not "sale_customers"."declined" and "sale_customers"."name" is not null and "sale_customers"."phone" is not null)),
	CONSTRAINT "sale_customers_name_chk" CHECK ("sale_customers"."name" is null or char_length("sale_customers"."name") between 2 and 80),
	CONSTRAINT "sale_customers_phone_chk" CHECK ("sale_customers"."phone" is null or "sale_customers"."phone" ~ '^\+[0-9]{8,15}$')
);
--> statement-breakpoint
CREATE TABLE "stock_visit_items" (
	"visit_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"qty" integer NOT NULL,
	CONSTRAINT "stock_visit_items_pk" PRIMARY KEY("visit_id","product_id"),
	CONSTRAINT "stock_visit_items_qty_chk" CHECK ("stock_visit_items"."qty" between 0 and 100000)
);
--> statement-breakpoint
CREATE TABLE "stock_visits" (
	"id" uuid PRIMARY KEY NOT NULL,
	"client_uuid" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"business_date" date NOT NULL,
	"visited_by" uuid NOT NULL,
	"restock_advised" boolean DEFAULT false NOT NULL,
	"note" text,
	"item_count" integer NOT NULL,
	"low_count" integer NOT NULL,
	"low_level" integer NOT NULL,
	"captured_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"late" boolean DEFAULT false NOT NULL,
	"is_dummy" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_visits_client_uuid_key" UNIQUE("client_uuid"),
	CONSTRAINT "stock_visits_counts_chk" CHECK ("stock_visits"."item_count" >= 1 and "stock_visits"."low_count" between 0 and "stock_visits"."item_count"),
	CONSTRAINT "stock_visits_note_chk" CHECK ("stock_visits"."note" is null or char_length("stock_visits"."note") <= 300)
);
--> statement-breakpoint
CREATE TABLE "traffic_reports" (
	"id" uuid PRIMARY KEY NOT NULL,
	"client_uuid" uuid NOT NULL,
	"shift_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"ba_id" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"business_date" date NOT NULL,
	"visitors" integer NOT NULL,
	"approached" integer NOT NULL,
	"browsing" integer NOT NULL,
	"store_uriage_transactions" integer,
	"note" text,
	"captured_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"recorded_by" uuid NOT NULL,
	"late" boolean DEFAULT false NOT NULL,
	"is_dummy" boolean DEFAULT false NOT NULL,
	CONSTRAINT "traffic_reports_client_uuid_key" UNIQUE("client_uuid"),
	CONSTRAINT "traffic_reports_shift_revision_key" UNIQUE("shift_id","revision"),
	CONSTRAINT "traffic_reports_revision_chk" CHECK ("traffic_reports"."revision" >= 1),
	CONSTRAINT "traffic_reports_counts_chk" CHECK ("traffic_reports"."visitors" between 0 and 100000 and "traffic_reports"."approached" between 0 and 100000
        and "traffic_reports"."browsing" between 0 and 100000
        and ("traffic_reports"."store_uriage_transactions" is null or "traffic_reports"."store_uriage_transactions" between 0 and 100000)),
	CONSTRAINT "traffic_reports_note_chk" CHECK ("traffic_reports"."note" is null or char_length("traffic_reports"."note") <= 300)
);
--> statement-breakpoint
ALTER TABLE "sale_customers" ADD CONSTRAINT "sale_customers_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_visit_items" ADD CONSTRAINT "stock_visit_items_visit_id_stock_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."stock_visits"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_visit_items" ADD CONSTRAINT "stock_visit_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_visits" ADD CONSTRAINT "stock_visits_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_visits" ADD CONSTRAINT "stock_visits_visited_by_users_id_fk" FOREIGN KEY ("visited_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "traffic_reports" ADD CONSTRAINT "traffic_reports_shift_id_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "traffic_reports" ADD CONSTRAINT "traffic_reports_ba_id_users_id_fk" FOREIGN KEY ("ba_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "traffic_reports" ADD CONSTRAINT "traffic_reports_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "traffic_reports" ADD CONSTRAINT "traffic_reports_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sale_customers_phone_idx" ON "sale_customers" USING btree ("phone") WHERE "sale_customers"."phone" is not null;--> statement-breakpoint
CREATE INDEX "stock_visit_items_product_idx" ON "stock_visit_items" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "stock_visits_outlet_idx" ON "stock_visits" USING btree ("outlet_id","recorded_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "stock_visits_date_idx" ON "stock_visits" USING btree ("business_date");--> statement-breakpoint
CREATE INDEX "traffic_reports_date_idx" ON "traffic_reports" USING btree ("business_date");--> statement-breakpoint
CREATE INDEX "traffic_reports_outlet_date_idx" ON "traffic_reports" USING btree ("outlet_id","business_date");--> statement-breakpoint
CREATE INDEX "traffic_reports_ba_date_idx" ON "traffic_reports" USING btree ("ba_id","business_date");--> statement-breakpoint
-- Field data is append only, like the audit log and the sale lines: INSERT and SELECT for the
-- application role (no UPDATE, DELETE or TRUNCATE) and a trigger as the second layer. Only the
-- purge of demo data may delete, as for sales (it sets app.allow_purge in its own transaction).
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE
  "sale_customers", "traffic_reports", "stock_visits", "stock_visit_items"
FROM tractivity_app;--> statement-breakpoint

CREATE TRIGGER "sale_customers_append_only"
  BEFORE UPDATE OR DELETE ON "sale_customers"
  FOR EACH ROW EXECUTE FUNCTION forbid_modification();--> statement-breakpoint
CREATE TRIGGER "sale_customers_no_truncate"
  BEFORE TRUNCATE ON "sale_customers"
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_truncate();--> statement-breakpoint

CREATE TRIGGER "traffic_reports_append_only"
  BEFORE UPDATE OR DELETE ON "traffic_reports"
  FOR EACH ROW EXECUTE FUNCTION forbid_modification();--> statement-breakpoint
CREATE TRIGGER "traffic_reports_no_truncate"
  BEFORE TRUNCATE ON "traffic_reports"
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_truncate();--> statement-breakpoint

CREATE TRIGGER "stock_visits_append_only"
  BEFORE UPDATE OR DELETE ON "stock_visits"
  FOR EACH ROW EXECUTE FUNCTION forbid_modification();--> statement-breakpoint
CREATE TRIGGER "stock_visits_no_truncate"
  BEFORE TRUNCATE ON "stock_visits"
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_truncate();--> statement-breakpoint

CREATE TRIGGER "stock_visit_items_append_only"
  BEFORE UPDATE OR DELETE ON "stock_visit_items"
  FOR EACH ROW EXECUTE FUNCTION forbid_modification();--> statement-breakpoint
CREATE TRIGGER "stock_visit_items_no_truncate"
  BEFORE TRUNCATE ON "stock_visit_items"
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_truncate();
