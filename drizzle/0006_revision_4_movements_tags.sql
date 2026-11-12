CREATE TABLE "stock_movements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"client_uuid" uuid NOT NULL,
	"kind" text NOT NULL,
	"from_outlet_id" uuid,
	"to_outlet_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"qty" integer NOT NULL,
	"note" text,
	"business_date" date NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"recorded_by" uuid NOT NULL,
	"is_dummy" boolean DEFAULT false NOT NULL,
	CONSTRAINT "stock_movements_kind_chk" CHECK ("stock_movements"."kind" in ('DELIVERY', 'TRANSFER')),
	CONSTRAINT "stock_movements_qty_chk" CHECK ("stock_movements"."qty" between 1 and 100000),
	CONSTRAINT "stock_movements_route_chk" CHECK (("stock_movements"."kind" = 'DELIVERY' and "stock_movements"."from_outlet_id" is null)
        or ("stock_movements"."kind" = 'TRANSFER' and "stock_movements"."from_outlet_id" is not null and "stock_movements"."from_outlet_id" <> "stock_movements"."to_outlet_id")),
	CONSTRAINT "stock_movements_note_chk" CHECK ("stock_movements"."note" is null or char_length("stock_movements"."note") <= 300)
);
--> statement-breakpoint
ALTER TABLE "traffic_reports" ADD COLUMN "competitor_tags" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_from_outlet_id_outlets_id_fk" FOREIGN KEY ("from_outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_to_outlet_id_outlets_id_fk" FOREIGN KEY ("to_outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "stock_movements_client_product_key" ON "stock_movements" USING btree ("client_uuid","product_id");--> statement-breakpoint
CREATE INDEX "stock_movements_to_idx" ON "stock_movements" USING btree ("to_outlet_id","occurred_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "stock_movements_from_idx" ON "stock_movements" USING btree ("from_outlet_id","occurred_at" DESC NULLS LAST);--> statement-breakpoint
-- Deliveries and transfers are append only like the other field records (D139).
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "stock_movements" FROM tractivity_app;--> statement-breakpoint
CREATE TRIGGER "stock_movements_append_only"
  BEFORE UPDATE OR DELETE ON "stock_movements"
  FOR EACH ROW EXECUTE FUNCTION forbid_modification();--> statement-breakpoint
CREATE TRIGGER "stock_movements_no_truncate"
  BEFORE TRUNCATE ON "stock_movements"
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_truncate();
