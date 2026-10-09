-- Least privilege for the application role (uriage_app). Tables created by the migrator already
-- grant SELECT, INSERT, UPDATE, DELETE to uriage_app through the default privileges set by
-- docker/db/init/schema-bootstrap.psql. This migration narrows that for the tables that must not
-- change, and lets the application read the migration history for /api/ready.

GRANT USAGE ON SCHEMA drizzle TO uriage_app;--> statement-breakpoint
GRANT SELECT ON TABLE drizzle.__drizzle_migrations TO uriage_app;--> statement-breakpoint

-- Append only: INSERT and SELECT only (4.2).
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE
  "stock_movements",
  "audit_log",
  "sales_order_lines",
  "order_promotions",
  "stock_opening_counts"
FROM uriage_app;--> statement-breakpoint

-- Sales can be created and voided (UPDATE, guarded by trigger) but never deleted.
REVOKE DELETE, TRUNCATE ON TABLE "sales_orders" FROM uriage_app;
