import { idParams } from '@/lib/api-schemas';
import { classificationExplainDto } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { explainStore } from '@/server/services/classification';

export const GET = route(
  {
    method: 'GET',
    path: '/classification/explain/{id}',
    access: STAFF,
    tag: 'Classification',
    summary: 'Why a store has its class: every rule and every condition with the value it saw',
    params: idParams,
    response: classificationExplainDto,
  },
  async ({ db, params, now }) => ({ data: await explainStore(db, now, params.id) }),
);
