import { z } from 'zod';
import { uuid } from '@/lib/api-schemas';
import { storeVariableValueBody } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { setStoreVariableValue } from '@/server/services/classification';

const params = z.object({ id: uuid(), key: z.string().regex(/^[a-z0-9_]{2,40}$/) });

export const PUT = route(
  {
    method: 'PUT',
    path: '/classification/stores/{id}/values/{key}',
    access: MANAGER_ONLY,
    tag: 'Classification',
    summary: 'Set the value of a manual variable for one store (kept as history, null clears it)',
    params,
    body: storeVariableValueBody,
    response: z.object({ ok: z.literal(true) }),
  },
  async ({ db, user, params: p, body, context, now }) => {
    await setStoreVariableValue(db, context, user, p.id, p.key, body.value, now);
    return { data: { ok: true as const } };
  },
);
