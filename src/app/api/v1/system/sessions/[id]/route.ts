import { z } from 'zod';
import { idParams } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { SUPERADMIN_ONLY } from '@/server/http/roles';
import { revokeAnySession } from '@/server/services/system';

export const DELETE = route(
  {
    method: 'DELETE',
    path: '/system/sessions/{id}',
    access: SUPERADMIN_ONLY,
    tag: 'System',
    summary: 'Sign one session out (Superadmin; not the one in use)',
    params: idParams,
    response: z.object({ ok: z.literal(true) }),
  },
  async ({ db, params, sessionId, context, now }) => {
    await revokeAnySession(db, context, sessionId, params.id, now);
    return { data: { ok: true as const } };
  },
);
