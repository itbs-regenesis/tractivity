import type { z } from 'zod';
import type { stockItemDto, stockListDto } from '@/lib/api-schemas-sales';

export type StockItem = z.infer<typeof stockItemDto>;
export type StockList = z.infer<typeof stockListDto>;
