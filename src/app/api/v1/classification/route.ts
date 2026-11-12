import { classificationQuery, classificationResultDto } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { classifyStores } from '@/server/services/classification';

export const GET = route(
  {
    method: 'GET',
    path: '/classification',
    access: STAFF,
    limit: 'heavy',
    tag: 'Classification',
    summary: "The class (S, A, B, C or the Manager's own) of every store, worked out now",
    query: classificationQuery,
    response: classificationResultDto,
  },
  async ({ db, query, now }) => ({
    data: await classifyStores(db, now, { regionId: query.regionId }),
  }),
);
