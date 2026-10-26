import { z } from 'zod';
import { kpiBody, kpiDto, kpiListQuery } from '@/lib/api-schemas-kpi';
import { route } from '@/server/http/api';
import { MANAGER_ONLY, STAFF } from '@/server/http/roles';
import { createKpi, listKpis } from '@/server/services/kpi';

export const GET = route(
  {
    method: 'GET',
    path: '/kpis',
    access: STAFF,
    tag: 'KPI',
    summary: 'KPIs with their current targets',
    query: kpiListQuery,
    response: z.object({ items: z.array(kpiDto) }),
  },
  async ({ db, query, now }) => ({
    data: { items: await listKpis(db, query.includeInactive === 'true', now) },
  }),
);

export const POST = route(
  {
    method: 'POST',
    path: '/kpis',
    access: MANAGER_ONLY,
    tag: 'KPI',
    summary: 'Create a KPI from a fixed metric and period',
    body: kpiBody,
    response: kpiDto,
    successStatus: 201,
  },
  async ({ db, body, context, now }) => ({ data: await createKpi(db, context, body, now) }),
);
