-- Revision 8, R1: the naming layer. "name" stays OUR name; "guardian_name" is the name Guardian uses.
-- Safe on a database that already holds production data: add nullable, backfill from the current
-- name (until a Regenesis name is known, both are the same), then enforce.
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "guardian_name" text;--> statement-breakpoint
ALTER TABLE "outlets" ADD COLUMN IF NOT EXISTS "guardian_name" text;--> statement-breakpoint
UPDATE "products" SET "guardian_name" = "name" WHERE "guardian_name" IS NULL;--> statement-breakpoint
UPDATE "outlets" SET "guardian_name" = "name" WHERE "guardian_name" IS NULL;--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "guardian_name" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "outlets" ALTER COLUMN "guardian_name" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "products_guardian_name_key" ON "products" USING btree (lower("guardian_name"));--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "outlets_guardian_name_key" ON "outlets" USING btree (lower("guardian_name"));
