import { copyTargetsBody, copyTargetsResultDto } from '@/lib/api-schemas-targets';
import { route } from '@/server/http/api';
import { copyTargets } from '@/server/services/targets';

export const POST = route(
  {
    method: 'POST',
    path: '/targets/copy',
    access: 'spv',
    tag: 'Targets',
    summary: 'Copy the targets of one month to another, for BAs that have none there',
    body: copyTargetsBody,
    response: copyTargetsResultDto,
  },
  async ({ db, body, context }) => ({ data: await copyTargets(db, context, body) }),
);
