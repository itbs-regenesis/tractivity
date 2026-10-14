import { businessDateOf, type YearMonth, yearMonthOf } from '@/domain/dates';
import {
  monthQuery,
  saveTargetsBody,
  saveTargetsResultDto,
  targetsListDto,
} from '@/lib/api-schemas-targets';
import { route } from '@/server/http/api';
import { listTargets, saveTargets } from '@/server/services/targets';

export const GET = route(
  {
    method: 'GET',
    path: '/targets',
    access: 'spv',
    tag: 'Targets',
    summary: 'Targets and achievement of every active BA for a month',
    query: monthQuery,
    response: targetsListDto,
  },
  async ({ db, now, query }) => {
    const month = (query.month ?? yearMonthOf(now)) as YearMonth;
    return {
      data: { month, today: businessDateOf(now), rows: await listTargets(db, month, now) },
    };
  },
);

export const PUT = route(
  {
    method: 'PUT',
    path: '/targets',
    access: 'spv',
    tag: 'Targets',
    summary: 'Set the targets of several BAs for a month at once (the bulk grid)',
    body: saveTargetsBody,
    response: saveTargetsResultDto,
  },
  async ({ db, body, context }) => ({ data: await saveTargets(db, context, body) }),
);
