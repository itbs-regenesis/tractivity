import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ImportResultDto } from '@/lib/api-schemas';
import type { Db } from '../db/client';
import { seedProductNames } from '../services/master-names';
import { importProducts } from '../services/products';

/** Where the 31 SKUs come from (Guardian names). The files ship with the app image. */
export const PRODUCT_SEED_FILE = path.join('data', 'uriage_products_seed.csv');
/** Our own (Regenesis) names for the products that have one: `guardian_name,regenesis_name`. */
export const PRODUCT_NAMES_FILE = path.join('data', 'uriage_product_names.csv');

/**
 * Loads the product catalogue from the seed CSV, then sets our names from the names file. Safe to
 * run again: products are matched by their Guardian name, so a second run updates instead of
 * duplicating, and a name a Manager chose later is never overwritten (D149). This is real data,
 * not demo data.
 */
export async function seedProducts(
  db: Db,
  file = PRODUCT_SEED_FILE,
  namesFile: string | null = PRODUCT_NAMES_FILE,
): Promise<ImportResultDto> {
  const result = await importProducts(db, null, readFileSync(file, 'utf8'), false);
  if (namesFile && result.issues.length === 0) {
    await seedProductNames(
      db,
      { requestId: 'seed-products', ip: null, actorUserId: null },
      readFileSync(namesFile, 'utf8'),
    );
  }
  return result;
}
