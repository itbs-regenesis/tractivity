CREATE TABLE "ba_outlets" (
	"ba_id" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ba_outlets" ADD CONSTRAINT "ba_outlets_ba_id_users_id_fk" FOREIGN KEY ("ba_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ba_outlets" ADD CONSTRAINT "ba_outlets_outlet_id_outlets_id_fk" FOREIGN KEY ("outlet_id") REFERENCES "public"."outlets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ba_outlets" ADD CONSTRAINT "ba_outlets_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ba_outlets_pair_key" ON "ba_outlets" USING btree ("ba_id","outlet_id");--> statement-breakpoint
CREATE INDEX "ba_outlets_outlet_idx" ON "ba_outlets" USING btree ("outlet_id");