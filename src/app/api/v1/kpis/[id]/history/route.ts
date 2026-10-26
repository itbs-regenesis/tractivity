import { idParams } from '@/lib/api-schemas';
import { kpiHistoryDto } from '@/lib/api-schemas-kpi';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { kpiHistory } from '@/server/services/kpi';

export const GET = route(
  {
    method: 'GET',
    path: '/kpis/{id}/history',
    access: STAFF,
    tag: 'KPI',
    summary: 'Every version of a KPI and of its targets',
    params: idParams,
    response: kpiHistoryDto,
  },
  async ({ db, params }) => ({ data: await kpiHistory(db, params.id) }),
);
