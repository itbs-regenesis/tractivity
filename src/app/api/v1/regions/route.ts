import { z } from 'zod';
import { regionBody, regionDto } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { MANAGER_ONLY, STAFF } from '@/server/http/roles';
import { createRegion, listRegions } from '@/server/services/org';

export const GET = route(
  {
    method: 'GET',
    path: '/regions',
    access: STAFF,
    tag: 'Master data',
    summary: 'List regions with outlet and DA counts',
    query: z.object({ includeInactive: z.enum(['true', 'false']).default('false') }),
    response: z.object({ items: z.array(regionDto) }),
  },
  async ({ db, query }) => ({
    data: { items: await listRegions(db, query.includeInactive === 'true') },
  }),
);

export const POST = route(
  {
    method: 'POST',
    path: '/regions',
    access: MANAGER_ONLY,
    tag: 'Master data',
    summary: 'Create a region',
    body: regionBody,
    response: regionDto,
    successStatus: 201,
  },
  async ({ db, body, context }) => ({ data: await createRegion(db, context, body) }),
);
