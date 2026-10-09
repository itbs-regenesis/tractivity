-- Constraints and triggers that Drizzle cannot express. Statements are separated by
-- "statement-breakpoint" markers because the migrator sends them one at a time.

-- ---------------------------------------------------------------------------------------------
-- Outlet price ranges never overlap for the same outlet and product (4.4, section 6).
-- NULL valid_to means open ended, which tstzrange treats as unbounded.
-- ---------------------------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint

ALTER TABLE "outlet_prices"
  ADD CONSTRAINT "outlet_prices_no_overlap"
  EXCLUDE USING gist (
    "outlet_id" WITH =,
    "product_id" WITH =,
    tstzrange("valid_from", "valid_to", '[)') WITH &&
  );--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Append only tables (4.2): the application role has no UPDATE/DELETE/TRUNCATE privilege on
-- them (migration 0002), and these triggers are the second layer. They also stop the owner by
-- accident; a deliberate change needs an explicit migration that drops the trigger.
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION forbid_modification() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'APPEND_ONLY: % on % is not allowed, this table only accepts INSERT',
    TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$;--> statement-breakpoint

CREATE TRIGGER "stock_movements_append_only"
  BEFORE UPDATE OR DELETE ON "stock_movements"
  FOR EACH ROW EXECUTE FUNCTION forbid_modification();--> statement-breakpoint
CREATE TRIGGER "stock_movements_no_truncate"
  BEFORE TRUNCATE ON "stock_movements"
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_modification();--> statement-breakpoint

CREATE TRIGGER "audit_log_append_only"
  BEFORE UPDATE OR DELETE ON "audit_log"
  FOR EACH ROW EXECUTE FUNCTION forbid_modification();--> statement-breakpoint
CREATE TRIGGER "audit_log_no_truncate"
  BEFORE TRUNCATE ON "audit_log"
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_modification();--> statement-breakpoint

CREATE TRIGGER "sales_order_lines_append_only"
  BEFORE UPDATE OR DELETE ON "sales_order_lines"
  FOR EACH ROW EXECUTE FUNCTION forbid_modification();--> statement-breakpoint
CREATE TRIGGER "sales_order_lines_no_truncate"
  BEFORE TRUNCATE ON "sales_order_lines"
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_modification();--> statement-breakpoint

CREATE TRIGGER "order_promotions_append_only"
  BEFORE UPDATE OR DELETE ON "order_promotions"
  FOR EACH ROW EXECUTE FUNCTION forbid_modification();--> statement-breakpoint
CREATE TRIGGER "order_promotions_no_truncate"
  BEFORE TRUNCATE ON "order_promotions"
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_modification();--> statement-breakpoint

CREATE TRIGGER "stock_opening_counts_append_only"
  BEFORE UPDATE OR DELETE ON "stock_opening_counts"
  FOR EACH ROW EXECUTE FUNCTION forbid_modification();--> statement-breakpoint
CREATE TRIGGER "stock_opening_counts_no_truncate"
  BEFORE TRUNCATE ON "stock_opening_counts"
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_modification();--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- A sale is immutable after creation except completed -> voided (4.4). The void fields are
-- validated by the sales_orders_void_chk CHECK; this trigger rejects every other change.
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION sales_orders_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'IMMUTABLE: sales_orders rows cannot be deleted'
      USING ERRCODE = 'restrict_violation';
  END IF;

  IF OLD.status <> 'completed' THEN
    RAISE EXCEPTION 'IMMUTABLE: a voided sale cannot change'
      USING ERRCODE = 'restrict_violation';
  END IF;

  IF NEW.status <> 'voided' THEN
    RAISE EXCEPTION 'IMMUTABLE: a sale can only change by being voided'
      USING ERRCODE = 'restrict_violation';
  END IF;

  IF ROW(NEW.id, NEW.receipt_no, NEW.client_uuid, NEW.outlet_id, NEW.created_by,
         NEW.occurred_at, NEW.business_date, NEW.gross_subtotal, NEW.discount_total,
         NEW.grand_total, NEW.note, NEW.is_backdated, NEW.backdated_reason, NEW.created_at)
     IS DISTINCT FROM
     ROW(OLD.id, OLD.receipt_no, OLD.client_uuid, OLD.outlet_id, OLD.created_by,
         OLD.occurred_at, OLD.business_date, OLD.gross_subtotal, OLD.discount_total,
         OLD.grand_total, OLD.note, OLD.is_backdated, OLD.backdated_reason, OLD.created_at)
  THEN
    RAISE EXCEPTION 'IMMUTABLE: only the void fields of a sale may change'
      USING ERRCODE = 'restrict_violation';
  END IF;

  RETURN NEW;
END;
$$;--> statement-breakpoint

CREATE TRIGGER "sales_orders_immutable"
  BEFORE UPDATE OR DELETE ON "sales_orders"
  FOR EACH ROW EXECUTE FUNCTION sales_orders_guard();--> statement-breakpoint
CREATE TRIGGER "sales_orders_no_truncate"
  BEFORE TRUNCATE ON "sales_orders"
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_modification();
