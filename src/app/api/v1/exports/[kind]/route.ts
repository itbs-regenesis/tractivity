import { z } from 'zod';
import { AppError } from '@/domain/errors';
import { analyticsQuery } from '@/lib/api-schemas-dash';
import { writeAudit } from '@/server/audit/audit';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import {
  buildTable,
  EXPORT_KINDS,
  type ExportKind,
  toCsv,
  toXlsx,
} from '@/server/services/exports';

const params = z.object({ kind: z.enum(EXPORT_KINDS) });
const query = analyticsQuery.extend({ format: z.enum(['csv', 'xlsx']).default('csv') });

export const GET = route(
  {
    method: 'GET',
    path: '/exports/{kind}',
    access: STAFF,
    tag: 'Exports',
    summary: 'Download a ranking table or the sales log as CSV or Excel',
    params,
    query,
    response: z.unknown(),
  },
  async ({ db, user, params: p, query: q, context }) => {
    const kind: ExportKind = p.kind;
    const table = await buildTable(db, user, kind, q);
    await writeAudit(db, context, {
      action: 'export.downloaded',
      entityType: 'export',
      entityId: kind,
      after: { format: q.format, rows: table.rows.length, from: q.from, to: q.to },
    });
    const stamp = `${q.from}_${q.to}`;
    if (q.format === 'xlsx') {
      const bytes = await toXlsx(table);
      return {
        data: null,
        response: new Response(bytes as BodyInit, {
          headers: {
            'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'content-disposition': `attachment; filename="retail-tracker-${kind}_${stamp}.xlsx"`,
          },
        }),
      };
    }
    if (q.format !== 'csv') throw new AppError('VALIDATION_FAILED');
    return {
      data: null,
      response: new Response(toCsv(table), {
        headers: {
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': `attachment; filename="retail-tracker-${kind}_${stamp}.csv"`,
        },
      }),
    };
  },
);
