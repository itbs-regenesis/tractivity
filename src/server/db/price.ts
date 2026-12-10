import { sql } from 'drizzle-orm';
import { saleItems, sales } from './schema';

/**
 * The list price of a sale line's product on the sale's business date (D172), or null when the
 * product never had one. Use only in a query that selects from `sales` joined with `sale_items`.
 */
export const priceOnSaleDay = sql<number | null>`(
  select pp.price_idr::int from product_prices pp
  where pp.product_id = ${saleItems.productId} and pp.valid_from <= ${sales.businessDate}
  order by pp.valid_from desc limit 1
)`;
