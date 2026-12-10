import { sql } from 'drizzle-orm';
import { saleItems, sales } from './schema';

/**
 * The price per unit that values a sale line: its own price when it was imported with one (D180),
 * otherwise the list price of the product on the sale's business date (D172), or null when the
 * product never had one. Use only in a query that selects from `sales` joined with `sale_items`.
 */
export const priceOnSaleDay = sql<number | null>`coalesce(${saleItems.unitPriceIdr}, (
  select pp.price_idr::int from product_prices pp
  where pp.product_id = ${saleItems.productId} and pp.valid_from <= ${sales.businessDate}
  order by pp.valid_from desc limit 1
))`;
