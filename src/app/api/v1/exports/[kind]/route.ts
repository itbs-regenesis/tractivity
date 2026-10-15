import { z } from 'zod';
import { AppError } from '@/domain/errors';
import { exportParams, exportQuery } from '@/lib/api-schemas-admin';
import { writeAudit } from '@/server/audit/audit';
import { route } from '@/server/http/api';
import { RateLimiter } from '@/server/http/rate-limit';
import { buildExport } from '@/server/services/exports';

/** Downloads are heavy: 10 per minute per user. */
const limiter = new RateLimiter(10, 60_000);

export const GET = route(
  {
    method: 'GET',
    path: '/exports/{kind}',
    access: 'spv',
    tag: 'Exports',
    summary: 'Download sales, ledger, target attainment or promotion performance as CSV or XLSX',
    params: exportParams,
    query: exportQuery,
    response: z.string(),
  },
  async ({ db, user, now, params, query, context }) => {
    const verdict = limiter.hit(user.id, now.getTime());
    if (!verdict.ok) {
      throw new AppError('RATE_LIMITED', { retryAfterSeconds: verdict.retryAfterSeconds });
    }
    const file = await buildExport(db, { kind: params.kind, ...query }, now);
    await writeAudit(db, context, {
      action: 'export.download',
      entityType: 'export',
      entityId: params.kind,
      after: {
        format: query.format,
        from: query.from ?? null,
        to: query.to ?? null,
        month: query.month ?? null,
        outletId: query.outletId ?? null,
      },
    });
    return {
      data: null,
      response: new Response(file.stream, {
        status: 200,
        headers: {
          'content-type': file.contentType,
          'content-disposition': `attachment; filename="${file.filename}"`,
        },
      }),
    };
  },
);
