import { AppError } from '@/domain/errors';
import { reportListDto, uploadQuery, uploadResultDto } from '@/lib/api-schemas-guardian';
import { MAX_UPLOAD_BYTES } from '@/server/guardian/sheet';
import { route } from '@/server/http/api';
import { MANAGER_ONLY, STAFF } from '@/server/http/roles';
import { listReports, uploadReport } from '@/server/services/guardian';

export const GET = route(
  {
    method: 'GET',
    path: '/guardian/reports',
    access: STAFF,
    tag: 'Guardian',
    summary: 'Imported Guardian reports',
    response: reportListDto,
  },
  async ({ db }) => ({ data: { items: await listReports(db) } }),
);

export const POST = route(
  {
    method: 'POST',
    path: '/guardian/reports',
    access: MANAGER_ONLY,
    limit: 'upload',
    tag: 'Guardian',
    summary: 'Upload a monthly Guardian report (raw CSV or XLSX body, file name in x-file-name)',
    query: uploadQuery,
    raw: { maxBytes: MAX_UPLOAD_BYTES },
    response: uploadResultDto,
    successStatus: 201,
  },
  async ({ db, query, file, context }) => {
    if (!file) throw new AppError('FILE_UNREADABLE', { reason: 'empty' });
    return {
      data: await uploadReport(db, context, {
        month: query.month,
        fileName: file.name,
        bytes: file.bytes,
        sheet: query.sheet,
        replace: query.replace,
      }),
    };
  },
);
