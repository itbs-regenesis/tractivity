-- Operator settings with their documented defaults (section 6, 4.3, 4.6, 4.10). These are
-- configuration, not demo data, so they ship with the schema. spv changes them in the app.
-- is_demo_data stays false; the demo seed sets it to true to show the banner.
INSERT INTO "app_settings" ("key", "value") VALUES
  ('void_window_minutes', '30'::jsonb),
  ('low_stock_threshold', '2'::jsonb),
  ('default_opening_qty', '6'::jsonb),
  ('cover_days_threshold', '3'::jsonb),
  ('idle_hours_threshold', '4'::jsonb),
  ('business_name', '"Uriage Sales"'::jsonb),
  ('is_demo_data', 'false'::jsonb)
ON CONFLICT ("key") DO NOTHING;
