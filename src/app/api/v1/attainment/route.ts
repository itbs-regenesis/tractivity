import type { BusinessDate } from '@/domain/dates';
import { attainmentDto, attainmentQuery } from '@/lib/api-schemas-kpi';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { attainmentFor } from '@/server/services/kpi';

export const GET = route(
  {
    method: 'GET',
    path: '/attainment',
    access: STAFF,
    limit: 'heavy',
    tag: 'KPI',
    summary: 'Attainment against target and combined score for every BA, for one period type',
    query: attainmentQuery,
    response: attainmentDto,
  },
  async ({ db, query, now }) => ({
    data: await attainmentFor(
      db,
      {
        period: query.period,
        date: query.date as BusinessDate,
        rangeEnd: query.rangeEnd as BusinessDate | undefined,
        regionId: query.regionId,
        baId: query.baId,
      },
      now,
    ),
  }),
);
