import { page } from '@/lib/api-schemas';
import { anomalyDto, anomalyListQuery } from '@/lib/api-schemas-dash';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { listAnomalies } from '@/server/services/anomalies';

export const GET = route(
  {
    method: 'GET',
    path: '/anomalies',
    access: STAFF,
    limit: 'heavy',
    tag: 'Anomalies',
    summary: 'Flags worth a look (never a penalty)',
    query: anomalyListQuery,
    response: page(anomalyDto),
  },
  async ({ db, query }) => ({ data: await listAnomalies(db, query) }),
);
