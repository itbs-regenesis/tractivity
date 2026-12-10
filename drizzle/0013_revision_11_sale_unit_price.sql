ALTER TABLE "sale_items" ADD COLUMN "unit_price_idr" integer;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_unit_price_chk" CHECK ("sale_items"."unit_price_idr" >= 0);