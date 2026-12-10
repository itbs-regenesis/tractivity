import { z } from 'zod';
import { daAnalyticsQuery } from '@/lib/api-schemas-analytics';
import { id as t } from '@/lib/i18n/id';
import { writeAudit } from '@/server/audit/audit';
import { route } from '@/server/http/api';
import { Gate } from '@/server/http/gate';
import { BA_ONLY } from '@/server/http/roles';
import { checkRange } from '@/server/services/analytics';
import { toXlsxBook } from '@/server/services/exports';
import { daWorkbookTables } from '@/server/services/exports-events';

/** As for the staff downloads: only a few workbooks are built at a time. */
const building = new Gate(2, 3);

export const GET = route(
  {
    method: 'GET',
    path: '/performance/analytics/export',
    access: BA_ONLY,
    limit: 'export',
    tag: 'KPI',
    summary: "Download the signed in DA's own sales analysis as an Excel file",
    query: daAnalyticsQuery,
    response: z.unknown(),
  },
  async ({ db, user, query, context, now }) => {
    const range = checkRange(query.from, query.to);
    const bytes = await building.run(async () => {
      const { tables } = await daWorkbookTables(db, user.id, range);
      return toXlsxBook(tables, {
        generatedAt: now,
        generatedBy: `${user.fullName} (${t.account.role[user.role]})`,
        from: range.from,
        to: range.to,
      });
    });
    await writeAudit(db, context, {
      action: 'export.downloaded',
      entityType: 'export',
      entityId: 'performa-saya',
      after: { format: 'xlsx', from: range.from, to: range.to, personalData: false },
    });
    return {
      data: null,
      response: new Response(bytes as BodyInit, {
        headers: {
          'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'content-disposition': `attachment; filename="tractivity-performa-saya_${range.from}_${range.to}.xlsx"`,
        },
      }),
    };
  },
);
