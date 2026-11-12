import { z } from 'zod';
import { idParams } from '@/lib/api-schemas';
import { setPasswordBody } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { SUPERADMIN_ONLY } from '@/server/http/roles';
import { setUserPassword } from '@/server/services/system';

export const POST = route(
  {
    method: 'POST',
    path: '/users/{id}/set-password',
    access: SUPERADMIN_ONLY,
    tag: 'Users',
    summary:
      'Set a chosen password for any account; the person must change it at the next sign in and is signed out everywhere (Superadmin)',
    params: idParams,
    body: setPasswordBody,
    response: z.object({ ok: z.literal(true) }),
  },
  async ({ db, params, body, context, now }) => {
    await setUserPassword(db, context, params.id, body.password, now);
    return { data: { ok: true as const } };
  },
);
