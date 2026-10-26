import { idParams, okDto } from '@/lib/api-schemas';
import { markAnomalyBody } from '@/lib/api-schemas-dash';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { markAnomaly } from '@/server/services/anomalies';

export const PATCH = route(
  {
    method: 'PATCH',
    path: '/anomalies/{id}',
    access: STAFF,
    tag: 'Anomalies',
    summary: 'Mark a flag as seen (DILIHAT) or dismiss it (ABAIKAN)',
    params: idParams,
    body: markAnomalyBody,
    response: okDto,
  },
  async ({ db, params, body, context, now }) => {
    await markAnomaly(db, context, params.id, body.status, now);
    return { data: { ok: true } };
  },
);
