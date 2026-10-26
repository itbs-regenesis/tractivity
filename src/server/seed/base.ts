import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ImportResultDto } from '@/lib/api-schemas';
import type { Db } from '../db/client';
import { importProducts } from '../services/products';

/** Where the 31 SKUs come from. The file ships with the app image. */
export const PRODUCT_SEED_FILE = path.join('data', 'uriage_products_seed.csv');

/**
 * Loads the product catalogue from the seed CSV. Safe to run again: products are matched by name,
 * so a second run updates instead of duplicating. This is real data, not demo data.
 */
export async function seedProducts(db: Db, file = PRODUCT_SEED_FILE): Promise<ImportResultDto> {
  return importProducts(db, null, readFileSync(file, 'utf8'), false);
}
