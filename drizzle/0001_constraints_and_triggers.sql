-- Constraints and triggers that Drizzle cannot express. Statements are separated by
-- "statement-breakpoint" markers because the migrator sends them one at a time.

-- ---------------------------------------------------------------------------------------------
-- Versions of one KPI, and of one target, never overlap in time (spec section 6). An open ended
-- version (valid_to is null) is unbounded on the right, and valid_to itself is exclusive.
-- ---------------------------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint

ALTER TABLE "kpi_definitions"
  ADD CONSTRAINT "kpi_definitions_no_overlap"
  EXCLUDE USING gist (
    "series_id" WITH =,
    daterange("valid_from", "valid_to", '[)') WITH &&
  );--> statement-breakpoint

ALTER TABLE "targets"
  ADD CONSTRAINT "targets_no_overlap"
  EXCLUDE USING gist (
    "series_id" WITH =,
    "scope" WITH =,
    (coalesce("ba_id", '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
    (coalesce("outlet_id", '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
    (coalesce("range_start", '0001-01-01'::date)) WITH =,
    daterange("valid_from", "valid_to", '[)') WITH &&
  );--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Append only tables: the audit log and the sale lines. The application role has no UPDATE,
-- DELETE or TRUNCATE privilege on them (migration 0002) and these triggers are the second layer.
-- Only the purge of demo data (scripts/purge-dummy.ts, run as the schema owner) may delete rows,
-- and it says so by setting app.allow_purge for its own transaction.
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION purge_allowed() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('app.allow_purge', true), '') = 'on'
$$;--> statement-breakpoint

CREATE FUNCTION forbid_modification() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND purge_allowed() THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'APPEND_ONLY: % on % is not allowed, this table only accepts INSERT',
    TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$;--> statement-breakpoint

CREATE FUNCTION forbid_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'APPEND_ONLY: TRUNCATE on % is not allowed', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$;--> statement-breakpoint

CREATE TRIGGER "audit_log_append_only"
  BEFORE UPDATE OR DELETE ON "audit_log"
  FOR EACH ROW EXECUTE FUNCTION forbid_modification();--> statement-breakpoint
CREATE TRIGGER "audit_log_no_truncate"
  BEFORE TRUNCATE ON "audit_log"
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_truncate();--> statement-breakpoint

CREATE TRIGGER "sale_items_append_only"
  BEFORE UPDATE OR DELETE ON "sale_items"
  FOR EACH ROW EXECUTE FUNCTION forbid_modification();--> statement-breakpoint
CREATE TRIGGER "sale_items_no_truncate"
  BEFORE TRUNCATE ON "sale_items"
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_truncate();--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- A sale is immutable after creation except for being voided, once (spec section 5: "hanya
-- void"). The sales_void_chk CHECK keeps the three void fields together.
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION sales_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF purge_allowed() THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'IMMUTABLE: sales cannot be deleted, void them instead'
      USING ERRCODE = 'restrict_violation';
  END IF;

  IF OLD.voided_at IS NOT NULL THEN
    RAISE EXCEPTION 'IMMUTABLE: a voided sale cannot change'
      USING ERRCODE = 'restrict_violation';
  END IF;

  IF (NEW.id, NEW.client_uuid, NEW.shift_id, NEW.ba_id, NEW.outlet_id, NEW.business_date,
      NEW.server_time, NEW.client_time, NEW.occurred_at, NEW.created_by, NEW.corrected_from,
      NEW.is_dummy)
     IS DISTINCT FROM
     (OLD.id, OLD.client_uuid, OLD.shift_id, OLD.ba_id, OLD.outlet_id, OLD.business_date,
      OLD.server_time, OLD.client_time, OLD.occurred_at, OLD.created_by, OLD.corrected_from,
      OLD.is_dummy) THEN
    RAISE EXCEPTION 'IMMUTABLE: only the void fields of a sale can change'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint

CREATE TRIGGER "sales_guard"
  BEFORE UPDATE OR DELETE ON "sales"
  FOR EACH ROW EXECUTE FUNCTION sales_guard();--> statement-breakpoint
CREATE TRIGGER "sales_no_truncate"
  BEFORE TRUNCATE ON "sales"
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_truncate();--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Shifts and their stock counts are never deleted, and a shift never moves to another BA, outlet
-- or day (spec: no physical delete of sales and stock data).
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION forbid_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF purge_allowed() THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'IMMUTABLE: % rows cannot be deleted', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$;--> statement-breakpoint

CREATE TRIGGER "shifts_no_delete"
  BEFORE DELETE ON "shifts"
  FOR EACH ROW EXECUTE FUNCTION forbid_delete();--> statement-breakpoint
CREATE TRIGGER "stock_counts_no_delete"
  BEFORE DELETE ON "stock_counts"
  FOR EACH ROW EXECUTE FUNCTION forbid_delete();--> statement-breakpoint

CREATE FUNCTION shifts_identity_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.ba_id, NEW.outlet_id, NEW.business_date)
     IS DISTINCT FROM (OLD.ba_id, OLD.outlet_id, OLD.business_date) THEN
    RAISE EXCEPTION 'IMMUTABLE: a shift cannot move to another BA, outlet or day'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint

CREATE TRIGGER "shifts_identity_guard"
  BEFORE UPDATE ON "shifts"
  FOR EACH ROW EXECUTE FUNCTION shifts_identity_guard();--> statement-breakpoint

-- ---------------------------------------------------------------------------------------------
-- Only a BA has a region (spec section 5).
-- ---------------------------------------------------------------------------------------------
CREATE FUNCTION ba_regions_role_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.ba_id AND role = 'BA') THEN
    RAISE EXCEPTION 'ROLE: only a user with role BA can belong to a region'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint

CREATE TRIGGER "ba_regions_role_guard"
  BEFORE INSERT OR UPDATE ON "ba_regions"
  FOR EACH ROW EXECUTE FUNCTION ba_regions_role_guard();
