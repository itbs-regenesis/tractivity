CREATE TABLE "scorecard_fields" (
	"id" uuid PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"label" text NOT NULL,
	"section" text DEFAULT 'Penilaian toko' NOT NULL,
	"kind" text NOT NULL,
	"required" boolean DEFAULT false NOT NULL,
	"help" text,
	"options" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scorecard_fields_kind_chk" CHECK ("scorecard_fields"."kind" in ('YESNO', 'TEXT', 'NUMBER', 'PHOTO', 'MATRIX')),
	CONSTRAINT "scorecard_fields_key_chk" CHECK ("scorecard_fields"."key" ~ '^[a-z0-9_]{2,40}$'),
	CONSTRAINT "scorecard_fields_label_chk" CHECK (char_length("scorecard_fields"."label") between 3 and 300)
);
--> statement-breakpoint
CREATE TABLE "scorecard_photos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"scorecard_id" uuid NOT NULL,
	"field_key" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scorecard_photos_size_chk" CHECK ("scorecard_photos"."size_bytes" between 1 and 10485760),
	CONSTRAINT "scorecard_photos_mime_chk" CHECK ("scorecard_photos"."mime_type" in ('image/jpeg', 'image/png', 'image/webp'))
);
--> statement-breakpoint
CREATE TABLE "scorecards" (
	"id" uuid PRIMARY KEY NOT NULL,
	"client_uuid" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"business_date" date NOT NULL,
	"visited_by" uuid NOT NULL,
	"answers" jsonb NOT NULL,
	"fields_snapshot" jsonb NOT NULL,
	"yes_count" integer DEFAULT 0 NOT NULL,
	"yes_total" integer DEFAULT 0 NOT NULL,
	"photo_count" integer DEFAULT 0 NOT NULL,
	"captured_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"late" boolean DEFAULT false NOT NULL,
	"is_dummy" boolean DEFAULT false NOT NULL,
	CONSTRAINT "scorecards_score_chk" CHECK ("scorecards"."yes_count" between 0 and "scorecards"."yes_total")
);
--> statement-breakpoint
CREATE TABLE "store_class_rules" (
	"id" uuid PRIMARY KEY NOT NULL,
	"class_id" uuid NOT NULL,
	"name" text NOT NULL,
	"match" text DEFAULT 'ALL' NOT NULL,
	"conditions" jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_class_rules_match_chk" CHECK ("store_class_rules"."match" in ('ALL', 'ANY'))
);
--> statement-breakpoint
CREATE TABLE "store_classes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"label" text NOT NULL,
	"rank" integer NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_classes_code_chk" CHECK ("store_classes"."code" ~ '^[A-Za-z0-9]{1,4}$')
);
--> statement-breakpoint
CREATE TABLE "store_variable_values" (
	"id" uuid PRIMARY KEY NOT NULL,
	"outlet_id" uuid NOT NULL,
	"variable_id" uuid NOT NULL,
	"value" jsonb,
	"set_by" uuid NOT NULL,
	"set_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "store_variables" (
	"id" uuid PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"label" text NOT NULL,
	"kind" text NOT NULL,
	"unit" text,
	"choices" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source" text DEFAULT 'MANUAL' NOT NULL,
	"source_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_variables_kind_chk" CHECK ("store_variables"."kind" in ('NUMBER', 'TEXT', 'CHOICE', 'BOOLEAN')),
	CONSTRAINT "store_variables_source_chk" CHECK ("store_variables"."source" in ('MANUAL', 'TRAFFIC_VISITORS_AVG', 'UNITS_PER_DAY_AVG', 'SCORECARD_SCORE', 'SCORECARD_FIELD')),
	CONSTRAINT "store_variables_key_chk" CHECK ("store_variables"."key" ~ '^[a-z0-9_]{2,40}$')
);
--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_role_chk";--> statement-breakpoint
ALTER TABLE "traffic_reports" ADD COLUMN "stock_out_note" text;--> statement-breakpoint
ALTER TABLE "traffic_reports" ADD COLUMN "competitor_activity" text;--> statement-breakpoint
ALTER TABLE "shifts" ADD COLUMN "work_shift" text;--> statement-breakpoint
ALTER TABLE "scorecard_photos" ADD CONSTRAINT "scorecard_photos_scorecard_id_scorecards_id_fk" FOREIGN KEY ("scorecard_id") REFERENCES "public"."scorecards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scorecards" ADD CONSTRAINT "scorecards_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scorecards" ADD CONSTRAINT "scorecards_visited_by_users_id_fk" FOREIGN KEY ("visited_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_class_rules" ADD CONSTRAINT "store_class_rules_class_id_store_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."store_classes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_variable_values" ADD CONSTRAINT "store_variable_values_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_variable_values" ADD CONSTRAINT "store_variable_values_variable_id_store_variables_id_fk" FOREIGN KEY ("variable_id") REFERENCES "public"."store_variables"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_variable_values" ADD CONSTRAINT "store_variable_values_set_by_users_id_fk" FOREIGN KEY ("set_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "scorecard_fields_key_key" ON "scorecard_fields" USING btree ("key");--> statement-breakpoint
CREATE INDEX "scorecard_photos_card_idx" ON "scorecard_photos" USING btree ("scorecard_id");--> statement-breakpoint
CREATE UNIQUE INDEX "scorecards_client_uuid_key" ON "scorecards" USING btree ("client_uuid");--> statement-breakpoint
CREATE INDEX "scorecards_outlet_idx" ON "scorecards" USING btree ("outlet_id","recorded_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "scorecards_date_idx" ON "scorecards" USING btree ("business_date");--> statement-breakpoint
CREATE INDEX "store_class_rules_class_idx" ON "store_class_rules" USING btree ("class_id");--> statement-breakpoint
CREATE UNIQUE INDEX "store_classes_code_key" ON "store_classes" USING btree (upper("code"));--> statement-breakpoint
CREATE UNIQUE INDEX "store_classes_default_key" ON "store_classes" USING btree ("is_default") WHERE "store_classes"."is_default" and "store_classes"."is_active";--> statement-breakpoint
CREATE INDEX "store_variable_values_idx" ON "store_variable_values" USING btree ("outlet_id","variable_id","set_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "store_variables_key_key" ON "store_variables" USING btree ("key");--> statement-breakpoint
ALTER TABLE "traffic_reports" ADD CONSTRAINT "traffic_reports_text_chk" CHECK (("traffic_reports"."stock_out_note" is null or char_length("traffic_reports"."stock_out_note") <= 500)
        and ("traffic_reports"."competitor_activity" is null or char_length("traffic_reports"."competitor_activity") <= 1000));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_role_chk" CHECK ("users"."role" in ('SUPERADMIN', 'MANAGER', 'SPV', 'BA'));--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_work_shift_chk" CHECK ("shifts"."work_shift" is null or "shifts"."work_shift" in ('PAGI', 'MIDDLE', 'SIANG'));--> statement-breakpoint
-- Scorecards, their pictures and the values of store variables are append only, like the other
-- field data: INSERT and SELECT for the application role and a trigger as the second layer. Only the
-- purge of demo data may delete (it sets app.allow_purge in its own transaction). The questions,
-- classes, variables and rules are settings of the Manager and stay editable, with every change
-- written to the audit log.
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE
  "scorecards", "scorecard_photos", "store_variable_values"
FROM tractivity_app;--> statement-breakpoint

CREATE TRIGGER "scorecards_append_only"
  BEFORE UPDATE OR DELETE ON "scorecards"
  FOR EACH ROW EXECUTE FUNCTION forbid_modification();--> statement-breakpoint
CREATE TRIGGER "scorecards_no_truncate"
  BEFORE TRUNCATE ON "scorecards"
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_truncate();--> statement-breakpoint

CREATE TRIGGER "scorecard_photos_append_only"
  BEFORE UPDATE OR DELETE ON "scorecard_photos"
  FOR EACH ROW EXECUTE FUNCTION forbid_modification();--> statement-breakpoint
CREATE TRIGGER "scorecard_photos_no_truncate"
  BEFORE TRUNCATE ON "scorecard_photos"
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_truncate();--> statement-breakpoint

CREATE TRIGGER "store_variable_values_append_only"
  BEFORE UPDATE OR DELETE ON "store_variable_values"
  FOR EACH ROW EXECUTE FUNCTION forbid_modification();--> statement-breakpoint
CREATE TRIGGER "store_variable_values_no_truncate"
  BEFORE TRUNCATE ON "store_variable_values"
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_truncate();
