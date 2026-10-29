import { z } from 'zod';
import { AppError } from '@/domain/errors';
import { analyticsQuery } from '@/lib/api-schemas-dash';
import { writeAudit } from '@/server/audit/audit';
import { route } from '@/server/http/api';
import { Gate } from '@/server/http/gate';
import { STAFF } from '@/server/http/roles';
import {
  buildTable,
  EXPORT_KINDS,
  type ExportKind,
  toCsv,
  toXlsx,
} from '@/server/services/exports';

/** Two files are built at a time and three more wait; the rest are told to try again. */
const building = new Gate(2, 3);

const params = z.object({ kind: z.enum(EXPORT_KINDS) });
const query = analyticsQuery.extend({ format: z.enum(['csv', 'xlsx']).default('csv') });

export const GET = route(
  {
    method: 'GET',
    path: '/exports/{kind}',
    access: STAFF,
    limit: 'export',
    tag: 'Exports',
    summary: 'Download a ranking table or the sales log as CSV or Excel',
    params,
    query,
    response: z.unknown(),
  },
  async ({ db, user, params: p, query: q, context }) => {
    const kind: ExportKind = p.kind;
    if (q.format !== 'csv' && q.format !== 'xlsx') throw new AppError('VALIDATION_FAILED');
    // the table and the file it becomes are what take memory: only a few are made at once
    const { table, bytes } = await building.run(async () => {
      const built = await buildTable(db, user, kind, q);
      return { table: built, bytes: q.format === 'xlsx' ? await toXlsx(built) : null };
    });
    await writeAudit(db, context, {
      action: 'export.downloaded',
      entityType: 'export',
      entityId: kind,
      after: { format: q.format, rows: table.rows.length, from: q.from, to: q.to },
    });
    const stamp = `${q.from}_${q.to}`;
    if (bytes) {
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
