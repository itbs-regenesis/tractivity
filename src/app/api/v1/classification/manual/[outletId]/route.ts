import { z } from 'zod';
import { uuid } from '@/lib/api-schemas';
import { manualBulkDto, manualClassBody } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { setManualClasses } from '@/server/services/classification';

export const PUT = route(
  {
    method: 'PUT',
    path: '/classification/manual/{outletId}',
    access: STAFF,
    tag: 'Classification',
    summary:
      'Set the class of one store by hand, with an optional note; a null class clears it (SPV, Manager, Superadmin)',
    params: z.object({ outletId: uuid() }),
    body: manualClassBody,
    response: manualBulkDto,
  },
  async ({ db, user, params, body, context, now }) => ({
    data: await setManualClasses(
      db,
      context,
      user,
      [params.outletId],
      body.classCode,
      body.note,
      now,
    ),
  }),
);
