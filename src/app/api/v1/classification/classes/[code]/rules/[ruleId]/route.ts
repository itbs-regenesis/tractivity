import { z } from 'zod';
import { uuid } from '@/lib/api-schemas';
import { classRuleBody, storeClassDto } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { saveClassRule } from '@/server/services/classification';

const params = z.object({ code: z.string().regex(/^[A-Za-z0-9]{1,4}$/), ruleId: uuid() });

export const PUT = route(
  {
    method: 'PUT',
    path: '/classification/classes/{code}/rules/{ruleId}',
    access: MANAGER_ONLY,
    tag: 'Classification',
    summary: 'Change or switch off a rule of a class',
    params,
    body: classRuleBody,
    response: storeClassDto,
  },
  async ({ db, params: p, body, context, now }) => ({
    data: await saveClassRule(db, context, p.code, p.ruleId, body, now),
  }),
);
