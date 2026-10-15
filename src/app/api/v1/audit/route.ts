import { page } from '@/lib/api-schemas';
import { auditQuery, auditRowDto } from '@/lib/api-schemas-admin';
import { route } from '@/server/http/api';
import { listAudit } from '@/server/services/admin';

export const GET = route(
  {
    method: 'GET',
    path: '/audit',
    access: 'spv',
    tag: 'Audit',
    summary: 'The audit log, newest first, with filters (read only)',
    query: auditQuery,
    response: page(auditRowDto),
  },
  async ({ db, query }) => ({ data: await listAudit(db, query) }),
);
