import { z } from 'zod';
import { classRuleBody, storeClassDto } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { saveClassRule } from '@/server/services/classification';

const params = z.object({ code: z.string().regex(/^[A-Za-z0-9]{1,4}$/) });

export const POST = route(
  {
    method: 'POST',
    path: '/classification/classes/{code}/rules',
    access: MANAGER_ONLY,
    tag: 'Classification',
    summary: 'Add a rule to a class: conditions on the variables, all or any of them',
    params,
    body: classRuleBody,
    response: storeClassDto,
    successStatus: 201,
  },
  async ({ db, params: p, body, context, now }) => ({
    data: await saveClassRule(db, context, p.code, null, body, now),
  }),
);
