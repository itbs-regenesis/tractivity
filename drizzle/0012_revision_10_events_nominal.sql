CREATE TABLE "product_prices" (
	"product_id" uuid NOT NULL,
	"price_idr" bigint NOT NULL,
	"valid_from" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_prices_pkey" PRIMARY KEY("product_id","valid_from"),
	CONSTRAINT "product_prices_price_chk" CHECK ("product_prices"."price_idr" >= 0)
);
--> statement-breakpoint
CREATE TABLE "promo_event_discounts" (
	"event_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"percent" numeric(5, 2) NOT NULL,
	CONSTRAINT "promo_event_discounts_percent_chk" CHECK ("promo_event_discounts"."percent" >= 0 and "promo_event_discounts"."percent" <= 100)
);
--> statement-breakpoint
CREATE TABLE "promo_event_outlets" (
	"event_id" uuid NOT NULL,
	"outlet_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "promo_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"note" text,
	"promo_types" text[] NOT NULL,
	"other_promo" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"deleted_by" uuid,
	"is_dummy" boolean DEFAULT false NOT NULL,
	CONSTRAINT "promo_events_dates_chk" CHECK ("promo_events"."end_date" >= "promo_events"."start_date"),
	CONSTRAINT "promo_events_types_chk" CHECK (cardinality("promo_events"."promo_types") >= 1 and "promo_events"."promo_types" <@ array['DISKON','BUNDLING','REFERRAL','WORKSHOP','GWP','LAINNYA']::text[])
);
--> statement-breakpoint
ALTER TABLE "kpi_definitions" DROP CONSTRAINT "kpi_definitions_metric_chk";--> statement-breakpoint
ALTER TABLE "product_prices" ADD CONSTRAINT "product_prices_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_event_discounts" ADD CONSTRAINT "promo_event_discounts_event_id_promo_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."promo_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_event_discounts" ADD CONSTRAINT "promo_event_discounts_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_event_outlets" ADD CONSTRAINT "promo_event_outlets_event_id_promo_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."promo_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_event_outlets" ADD CONSTRAINT "promo_event_outlets_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_events" ADD CONSTRAINT "promo_events_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "promo_events" ADD CONSTRAINT "promo_events_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "promo_event_discounts_pair_key" ON "promo_event_discounts" USING btree ("event_id","product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "promo_event_outlets_pair_key" ON "promo_event_outlets" USING btree ("event_id","outlet_id");--> statement-breakpoint
CREATE INDEX "promo_event_outlets_outlet_idx" ON "promo_event_outlets" USING btree ("outlet_id");--> statement-breakpoint
CREATE INDEX "promo_events_dates_idx" ON "promo_events" USING btree ("start_date","end_date");--> statement-breakpoint
ALTER TABLE "kpi_definitions" ADD CONSTRAINT "kpi_definitions_metric_chk" CHECK ("kpi_definitions"."metric" in ('unit_terjual', 'unit_terjual_per_sku', 'jumlah_transaksi', 'unit_per_transaksi', 'hari_aktif', 'nominal_transaksi'));--> statement-breakpoint
-- Every change of a product's list price is kept, whatever path made it (master data screen, CSV import,
-- seed, script), so a sale is always valued at the price of its own day (D172). The first price of a
-- product applies from 2000-01-01 so that history recorded before this migration has a value.
CREATE FUNCTION record_product_price() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.rrp_idr IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.rrp_idr IS NOT DISTINCT FROM OLD.rrp_idr THEN RETURN NEW; END IF;
  INSERT INTO product_prices (product_id, price_idr, valid_from)
  VALUES (
    NEW.id,
    NEW.rrp_idr,
    CASE WHEN EXISTS (SELECT 1 FROM product_prices WHERE product_id = NEW.id)
      THEN (now() AT TIME ZONE 'Asia/Jakarta')::date
      ELSE DATE '2000-01-01'
    END
  )
  ON CONFLICT (product_id, valid_from) DO UPDATE SET price_idr = EXCLUDED.price_idr;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER products_price_history AFTER INSERT OR UPDATE OF rrp_idr ON "products"
  FOR EACH ROW EXECUTE FUNCTION record_product_price();
--> statement-breakpoint
INSERT INTO "product_prices" (product_id, price_idr, valid_from)
  SELECT id, rrp_idr, DATE '2000-01-01' FROM "products" WHERE rrp_idr IS NOT NULL
  ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- prices and events are never deleted; an event is hidden with deleted_at
REVOKE DELETE, TRUNCATE ON TABLE "product_prices", "promo_events" FROM tractivity_app;
--> statement-breakpoint
REVOKE TRUNCATE ON TABLE "promo_event_outlets", "promo_event_discounts" FROM tractivity_app;
