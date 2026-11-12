import { z } from 'zod';
import { analyticsQuery } from '@/lib/api-schemas-dash';
import { id as t } from '@/lib/i18n/id';
import { writeAudit } from '@/server/audit/audit';
import { route } from '@/server/http/api';
import { Gate } from '@/server/http/gate';
import { MANAGER_ONLY } from '@/server/http/roles';
import { allExportKinds, buildTable, toXlsxBook } from '@/server/services/exports';

/** The whole workbook is the heaviest download: one at a time, two more may wait. */
const building = new Gate(1, 2);

export const GET = route(
  {
    method: 'GET',
    path: '/exports/all',
    access: MANAGER_ONLY,
    limit: 'export',
    tag: 'Exports',
    summary:
      'Every dataset in one Excel file, one sheet each: daily data for the period, master data and accounts in full',
    query: analyticsQuery,
    response: z.unknown(),
  },
  async ({ db, user, query, context, now }) => {
    const kinds = allExportKinds(user.role);
    const tables = await building.run(async () => {
      const built = [];
      for (const kind of kinds) built.push(await buildTable(db, user, kind, query));
      return built;
    });
    const bytes = await building.run(() =>
      toXlsxBook(tables, {
        generatedAt: now,
        generatedBy: `${user.fullName} (${t.account.role[user.role]})`,
        from: query.from,
        to: query.to,
      }),
    );
    await writeAudit(db, context, {
      action: 'export.downloaded',
      entityType: 'export',
      entityId: 'all',
      after: {
        format: 'xlsx',
        sheets: tables.map((t) => ({ name: t.name, rows: t.rows.length })),
        from: query.from,
        to: query.to,
        personalData: true,
      },
    });
    return {
      data: null,
      response: new Response(bytes as BodyInit, {
        headers: {
          'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'content-disposition': `attachment; filename="tractivity-semua-data_${query.from}_${query.to}.xlsx"`,
        },
      }),
    };
  },
);
