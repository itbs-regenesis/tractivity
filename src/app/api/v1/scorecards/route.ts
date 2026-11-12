import { AppError } from '@/domain/errors';
import {
  scorecardDetailDto,
  scorecardListQuery,
  scorecardPage,
  scorecardSubmitData,
} from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { Gate } from '@/server/http/gate';
import { STAFF } from '@/server/http/roles';
import {
  createScorecard,
  listScorecards,
  MAX_FORM_BYTES,
  MAX_PHOTOS_PER_FORM,
  type UploadedPhoto,
} from '@/server/services/scorecards';

/**
 * A form with pictures is the heaviest write of the app: two are handled at once and a few more wait,
 * the rest are told to try again in a few seconds (D135), so a burst of uploads cannot take the
 * memory of the process from everybody else.
 */
const intake = new Gate(2, 4);

export const GET = route(
  {
    method: 'GET',
    path: '/scorecards',
    access: STAFF,
    tag: 'Scorecards',
    summary: 'Scorecard visits, newest first',
    query: scorecardListQuery,
    response: scorecardPage,
  },
  async ({ db, query }) => ({
    data: await listScorecards(db, {
      from: query.from,
      to: query.to,
      regionId: query.regionId,
      outletId: query.outletId,
      limit: query.limit,
      cursor: query.cursor,
    }),
  }),
);

/**
 * The form arrives as one multipart body: a `data` part with the answers as JSON and any number of
 * picture parts named `photo:<question key>`. It is read raw (bounded) so the size and rate limits
 * of the route wrapper apply, and parsed here; every picture is checked by its first bytes in the
 * service, never by the name or type the browser sent.
 */
export const POST = route(
  {
    method: 'POST',
    path: '/scorecards',
    access: STAFF,
    limit: 'upload',
    tag: 'Scorecards',
    summary:
      'Record a scorecard visit (multipart: JSON part "data" and picture parts "photo:<key>"; idempotent on clientUuid)',
    raw: { maxBytes: MAX_FORM_BYTES },
    response: scorecardDetailDto,
    successStatus: 201,
  },
  async ({ db, user, request, file, context, now }) =>
    intake.run(async () => {
      if (!file) throw new AppError('FILE_UNREADABLE', { reason: 'empty' });
      const contentType = request.headers.get('content-type') ?? '';
      if (!contentType.toLowerCase().startsWith('multipart/form-data')) {
        throw new AppError('FILE_TYPE_UNSUPPORTED');
      }
      let form: FormData;
      try {
        form = await new Response(file.bytes as BodyInit, {
          headers: { 'content-type': contentType },
        }).formData();
      } catch {
        throw new AppError('FILE_UNREADABLE', { reason: 'form' });
      }
      const dataPart = form.get('data');
      if (typeof dataPart !== 'string') {
        throw new AppError('VALIDATION_FAILED', {
          fields: [{ path: 'data', message: 'required' }],
        });
      }
      let json: unknown;
      try {
        json = JSON.parse(dataPart);
      } catch {
        throw new AppError('VALIDATION_FAILED', {
          fields: [{ path: 'data', message: 'invalid_json' }],
        });
      }
      const parsed = scorecardSubmitData.safeParse(json);
      if (!parsed.success) {
        throw new AppError('VALIDATION_FAILED', {
          fields: parsed.error.issues.map((issue) => ({
            path: ['data', ...issue.path].join('.'),
            message: issue.code,
          })),
        });
      }
      const photos: UploadedPhoto[] = [];
      for (const [name, value] of form.entries()) {
        if (!name.startsWith('photo:')) continue;
        if (typeof value === 'string') throw new AppError('FILE_UNREADABLE', { reason: 'photo' });
        if (photos.length >= MAX_PHOTOS_PER_FORM) {
          throw new AppError('VALIDATION_FAILED', {
            fields: [{ path: 'photos', message: 'too_many' }],
          });
        }
        photos.push({
          fieldKey: name.slice('photo:'.length),
          fileName: (value.name || 'foto').slice(0, 120),
          bytes: new Uint8Array(await value.arrayBuffer()),
        });
      }
      return { data: await createScorecard(db, context, user, parsed.data, photos, now) };
    }),
);
