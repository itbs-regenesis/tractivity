import { z } from 'zod';
import { idParams } from '@/lib/api-schemas';
import { reportDto } from '@/lib/api-schemas-guardian';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { finalizeReport } from '@/server/services/guardian';

export const POST = route(
  {
    method: 'POST',
    path: '/guardian/reports/{id}/finalize',
    access: MANAGER_ONLY,
    tag: 'Guardian',
    summary: 'Reconcile the claims of the month with the report and mark the month final',
    params: idParams,
    response: z.object({
      report: reportDto,
      results: z.number().int(),
      ignoredRows: z.number().int(),
    }),
  },
  async ({ db, params, context, now }) => ({
    data: await finalizeReport(db, context, params.id, now),
  }),
);
