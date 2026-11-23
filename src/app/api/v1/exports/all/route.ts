import { z } from 'zod';
import { isManagerRole } from '@/domain/enums';
import { analyticsQuery } from '@/lib/api-schemas-dash';
import { id as t } from '@/lib/i18n/id';
import { writeAudit } from '@/server/audit/audit';
import { route } from '@/server/http/api';
import { Gate } from '@/server/http/gate';
import { STAFF } from '@/server/http/roles';
import { allExportKinds, buildTable, filtersOf, toXlsxBook } from '@/server/services/exports';

/** The whole workbook is the heaviest download: one at a time, two more may wait. */
const building = new Gate(1, 2);

export const GET = route(
  {
    method: 'GET',
    path: '/exports/all',
    access: STAFF,
    limit: 'export',
    tag: 'Exports',
    summary:
      'Every dataset the role may take in one Excel file, one sheet each: daily data for the period, master data and accounts in full for the Manager and Superadmin; the SPV gets the operational sheets only, without customers, accounts, settings or the audit log',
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
        filters: filtersOf(query),
        // customers appear only in the Manager's file (the sales log and the customer sheet)
        personalData: isManagerRole(user.role),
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
