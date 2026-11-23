CREATE TABLE "store_class_overrides" (
	"id" uuid PRIMARY KEY NOT NULL,
	"outlet_id" uuid NOT NULL,
	"class_id" uuid NOT NULL,
	"note" text,
	"set_by" uuid NOT NULL,
	"set_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cleared_at" timestamp with time zone,
	"cleared_by" uuid
);
--> statement-breakpoint
ALTER TABLE "store_variables" DROP CONSTRAINT IF EXISTS "store_variables_source_chk";--> statement-breakpoint
ALTER TABLE "store_class_overrides" ADD CONSTRAINT "store_class_overrides_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_class_overrides" ADD CONSTRAINT "store_class_overrides_class_id_store_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."store_classes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_class_overrides" ADD CONSTRAINT "store_class_overrides_set_by_users_id_fk" FOREIGN KEY ("set_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_class_overrides" ADD CONSTRAINT "store_class_overrides_cleared_by_users_id_fk" FOREIGN KEY ("cleared_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "store_class_overrides_open_key" ON "store_class_overrides" USING btree ("outlet_id") WHERE "store_class_overrides"."cleared_at" is null;--> statement-breakpoint
CREATE INDEX "store_class_overrides_outlet_idx" ON "store_class_overrides" USING btree ("outlet_id");--> statement-breakpoint
ALTER TABLE "store_variables" ADD CONSTRAINT "store_variables_source_chk" CHECK ("store_variables"."source" in ('MANUAL', 'TRAFFIC_VISITORS_AVG', 'UNITS_PER_DAY_AVG', 'SCORECARD_SCORE', 'SCORECARD_FIELD', 'OUTLET_ATTRIBUTE'));--> statement-breakpoint
-- Built in variables read from the store master data (R6). Only on a database that already has its
-- variables: a fresh one gets them from the application defaults. Safe to run again.
INSERT INTO "store_variables" ("id", "key", "label", "kind", "unit", "choices", "source", "source_config", "sort_order", "is_active")
SELECT uuidv7(), v.key, v.label, 'TEXT', NULL, '[]'::jsonb, 'OUTLET_ATTRIBUTE', jsonb_build_object('attribute', v.attribute),
  (SELECT COALESCE(MAX("sort_order"), 0) FROM "store_variables") + v.step, true
FROM (VALUES
  ('toko_nama', 'Nama toko (nama kita)', 'name', 10),
  ('toko_nama_guardian', 'Nama toko menurut Guardian', 'guardian_name', 20),
  ('toko_kota', 'Kota toko', 'city', 30),
  ('toko_wilayah', 'Wilayah toko', 'region', 40)
) AS v(key, label, attribute, step)
WHERE EXISTS (SELECT 1 FROM "store_variables")
  AND NOT EXISTS (SELECT 1 FROM "store_variables" s WHERE s."key" = v.key);--> statement-breakpoint
-- the role is called DA now (D150): refresh the stored label of the built in traffic variable
UPDATE "store_variables" SET "label" = replace("label", '(Data Traffic BA)', '(Data Traffic DA)')
WHERE "key" = 'traffic_pengunjung_rata' AND "label" LIKE '%(Data Traffic BA)';
--> statement-breakpoint
-- the hand typed "Lokasi atau mal" is replaced by the variables read from the master data: switch it
-- off, but only when nobody has typed a value into it (nothing that exists is lost)
UPDATE "store_variables" SET "is_active" = false
WHERE "key" = 'lokasi' AND "source" = 'MANUAL' AND "is_active"
  AND NOT EXISTS (SELECT 1 FROM "store_variable_values" x WHERE x."variable_id" = "store_variables"."id");
