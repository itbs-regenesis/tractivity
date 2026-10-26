import type { z } from 'zod';
import type { ratioHistoryDto, reportListDto } from '@/lib/api-schemas-guardian';

export type RatioHistory = z.infer<typeof ratioHistoryDto>;
export type ReportList = z.infer<typeof reportListDto>;
