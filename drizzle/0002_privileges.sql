-- Least privilege for the application role (tractivity_app). Tables created by the migrator already
-- grant SELECT, INSERT, UPDATE, DELETE to tractivity_app through the default privileges set by
-- docker/db/init/schema-bootstrap.psql. This migration narrows that, and lets the application
-- read the migration history for /api/ready.

GRANT USAGE ON SCHEMA drizzle TO tractivity_app;--> statement-breakpoint
GRANT SELECT ON TABLE drizzle.__drizzle_migrations TO tractivity_app;--> statement-breakpoint

-- Append only: INSERT and SELECT only.
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "audit_log", "sale_items" FROM tractivity_app;--> statement-breakpoint

-- Nothing the business keeps is ever deleted by the application: sales and stock are voided or
-- corrected, accounts are deactivated, KPIs and targets are versioned. What stays deletable is
-- working data: login attempts, recovery codes, import rows and results, aliases, templates and
-- non working days.
REVOKE DELETE, TRUNCATE ON TABLE
  "users",
  "sessions",
  "regions",
  "outlets",
  "products",
  "shifts",
  "stock_counts",
  "sales",
  "kpi_definitions",
  "targets",
  "anomaly_flags",
  "guardian_reports",
  "app_settings"
FROM tractivity_app;--> statement-breakpoint

REVOKE TRUNCATE ON TABLE
  "login_attempts",
  "recovery_codes",
  "guardian_report_rows",
  "reconciliation_results",
  "name_aliases",
  "import_templates",
  "non_working_days"
FROM tractivity_app;
