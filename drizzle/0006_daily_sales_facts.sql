-- Daily sales facts: the aggregated tables the dashboard reads (spec section 11: "keep
-- dashboards on aggregated queries"). They are derived data, kept in step with the sales tables
-- by triggers in the same transaction, so a sale, a void or a direct insert can never leave them
-- behind. They count completed (not voided) sales only; returns are read from the requests
-- because they are few and belong to the month they are approved in.

CREATE TABLE "sales_daily_orders" (
  "business_date" date NOT NULL,
  "outlet_id" uuid NOT NULL REFERENCES "outlets"("id"),
  "user_id" uuid NOT NULL REFERENCES "users"("id"),
  "orders" integer NOT NULL DEFAULT 0,
  "gross" bigint NOT NULL DEFAULT 0,
  "discount" bigint NOT NULL DEFAULT 0,
  "net" bigint NOT NULL DEFAULT 0,
  CONSTRAINT "sales_daily_orders_pkey" PRIMARY KEY ("business_date", "outlet_id", "user_id")
);--> statement-breakpoint

CREATE TABLE "sales_daily_lines" (
  "business_date" date NOT NULL,
  "outlet_id" uuid NOT NULL REFERENCES "outlets"("id"),
  "user_id" uuid NOT NULL REFERENCES "users"("id"),
  "product_id" uuid NOT NULL REFERENCES "products"("id"),
  "orders" integer NOT NULL DEFAULT 0,
  "units" integer NOT NULL DEFAULT 0,
  "gift_units" integer NOT NULL DEFAULT 0,
  "gross" bigint NOT NULL DEFAULT 0,
  "discount" bigint NOT NULL DEFAULT 0,
  "net" bigint NOT NULL DEFAULT 0,
  CONSTRAINT "sales_daily_lines_pkey" PRIMARY KEY ("business_date", "outlet_id", "user_id", "product_id")
);--> statement-breakpoint

CREATE INDEX "sales_daily_lines_user_idx" ON "sales_daily_lines" ("user_id", "business_date");--> statement-breakpoint
CREATE INDEX "sales_daily_lines_product_idx" ON "sales_daily_lines" ("product_id", "business_date");--> statement-breakpoint

COMMENT ON TABLE "sales_daily_orders" IS 'Derived: completed sales per business date, outlet and BA. Maintained by triggers on sales_orders.';--> statement-breakpoint
COMMENT ON TABLE "sales_daily_lines" IS 'Derived: completed sale lines per business date, outlet, BA and SKU. Maintained by triggers on sales_order_lines.';--> statement-breakpoint

-- a new completed sale
CREATE FUNCTION "sales_daily_order_insert"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'completed' THEN
    INSERT INTO sales_daily_orders AS d (business_date, outlet_id, user_id, orders, gross, discount, net)
    VALUES (NEW.business_date, NEW.outlet_id, NEW.created_by, 1, NEW.gross_subtotal, NEW.discount_total, NEW.grand_total)
    ON CONFLICT (business_date, outlet_id, user_id) DO UPDATE SET
      orders = d.orders + 1,
      gross = d.gross + EXCLUDED.gross,
      discount = d.discount + EXCLUDED.discount,
      net = d.net + EXCLUDED.net;
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint

CREATE TRIGGER "sales_orders_daily_insert" AFTER INSERT ON "sales_orders"
FOR EACH ROW EXECUTE FUNCTION "sales_daily_order_insert"();--> statement-breakpoint

-- a line of a completed sale (lines are inserted after their order)
CREATE FUNCTION "sales_daily_line_insert"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  o sales_orders%ROWTYPE;
BEGIN
  SELECT * INTO o FROM sales_orders WHERE id = NEW.order_id;
  IF FOUND AND o.status = 'completed' THEN
    INSERT INTO sales_daily_lines AS d
      (business_date, outlet_id, user_id, product_id, orders, units, gift_units, gross, discount, net)
    VALUES (
      o.business_date, o.outlet_id, o.created_by, NEW.product_id,
      CASE WHEN NEW.is_gift THEN 0 ELSE 1 END,
      CASE WHEN NEW.is_gift THEN 0 ELSE NEW.qty END,
      CASE WHEN NEW.is_gift THEN NEW.qty ELSE 0 END,
      NEW.line_subtotal, NEW.line_discount + NEW.basket_discount_alloc, NEW.line_total)
    ON CONFLICT (business_date, outlet_id, user_id, product_id) DO UPDATE SET
      orders = d.orders + EXCLUDED.orders,
      units = d.units + EXCLUDED.units,
      gift_units = d.gift_units + EXCLUDED.gift_units,
      gross = d.gross + EXCLUDED.gross,
      discount = d.discount + EXCLUDED.discount,
      net = d.net + EXCLUDED.net;
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint

CREATE TRIGGER "sales_order_lines_daily_insert" AFTER INSERT ON "sales_order_lines"
FOR EACH ROW EXECUTE FUNCTION "sales_daily_line_insert"();--> statement-breakpoint

-- a void takes the sale out of the facts again
CREATE FUNCTION "sales_daily_order_void"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'completed' AND NEW.status = 'voided' THEN
    UPDATE sales_daily_orders SET
      orders = orders - 1,
      gross = gross - OLD.gross_subtotal,
      discount = discount - OLD.discount_total,
      net = net - OLD.grand_total
    WHERE business_date = OLD.business_date AND outlet_id = OLD.outlet_id AND user_id = OLD.created_by;

    UPDATE sales_daily_lines d SET
      orders = d.orders - s.orders,
      units = d.units - s.units,
      gift_units = d.gift_units - s.gift_units,
      gross = d.gross - s.gross,
      discount = d.discount - s.discount,
      net = d.net - s.net
    FROM (
      SELECT product_id,
             count(*) FILTER (WHERE NOT is_gift)::int AS orders,
             coalesce(sum(qty) FILTER (WHERE NOT is_gift), 0)::int AS units,
             coalesce(sum(qty) FILTER (WHERE is_gift), 0)::int AS gift_units,
             sum(line_subtotal) AS gross,
             sum(line_discount + basket_discount_alloc) AS discount,
             sum(line_total) AS net
      FROM sales_order_lines WHERE order_id = OLD.id GROUP BY product_id
    ) s
    WHERE d.business_date = OLD.business_date AND d.outlet_id = OLD.outlet_id
      AND d.user_id = OLD.created_by AND d.product_id = s.product_id;
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint

CREATE TRIGGER "sales_orders_daily_void" AFTER UPDATE OF status ON "sales_orders"
FOR EACH ROW EXECUTE FUNCTION "sales_daily_order_void"();--> statement-breakpoint

-- the facts of the sales that already exist
INSERT INTO sales_daily_orders (business_date, outlet_id, user_id, orders, gross, discount, net)
SELECT business_date, outlet_id, created_by, count(*), sum(gross_subtotal), sum(discount_total), sum(grand_total)
FROM sales_orders WHERE status = 'completed'
GROUP BY business_date, outlet_id, created_by;--> statement-breakpoint

INSERT INTO sales_daily_lines
  (business_date, outlet_id, user_id, product_id, orders, units, gift_units, gross, discount, net)
SELECT o.business_date, o.outlet_id, o.created_by, l.product_id,
       count(*) FILTER (WHERE NOT l.is_gift),
       coalesce(sum(l.qty) FILTER (WHERE NOT l.is_gift), 0),
       coalesce(sum(l.qty) FILTER (WHERE l.is_gift), 0),
       sum(l.line_subtotal), sum(l.line_discount + l.basket_discount_alloc), sum(l.line_total)
FROM sales_order_lines l JOIN sales_orders o ON o.id = l.order_id
WHERE o.status = 'completed'
GROUP BY o.business_date, o.outlet_id, o.created_by, l.product_id;
