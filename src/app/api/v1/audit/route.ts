import { auditEntryDto, auditQuery, page } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { listAudit } from '@/server/services/audit-log';

export const GET = route(
  {
    method: 'GET',
    path: '/audit',
    access: MANAGER_ONLY,
    tag: 'Audit',
    summary: 'The audit log, newest first (read only)',
    query: auditQuery,
    response: page(auditEntryDto),
  },
  async ({ db, query }) => ({
    data: await listAudit(db, {
      action: query.action,
      entityType: query.entityType,
      limit: query.limit,
      cursor: query.cursor,
    }),
  }),
);
