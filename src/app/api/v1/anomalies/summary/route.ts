import { anomalySummaryDto } from '@/lib/api-schemas-dash';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { anomalySummary } from '@/server/services/anomalies';

export const GET = route(
  {
    method: 'GET',
    path: '/anomalies/summary',
    access: STAFF,
    tag: 'Anomalies',
    summary: 'How many new flags there are, by kind',
    response: anomalySummaryDto,
  },
  async ({ db }) => ({ data: await anomalySummary(db) }),
);
