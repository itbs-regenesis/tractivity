import { z } from 'zod';
import { idParams } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { STAFF } from '@/server/http/roles';
import { getScorecardPhoto } from '@/server/services/scorecards';

/** A picture of a scorecard visit. Only signed in staff get it; it is never cached or sniffed. */
export const GET = route(
  {
    method: 'GET',
    path: '/scorecards/photos/{id}',
    access: STAFF,
    tag: 'Scorecards',
    summary: 'The bytes of one scorecard picture (JPEG, PNG or WebP)',
    params: idParams,
    response: z.unknown(),
  },
  async ({ db, params }) => {
    const photo = await getScorecardPhoto(db, params.id);
    return {
      data: null,
      response: new Response(new Uint8Array(photo.bytes), {
        headers: {
          'content-type': photo.mime,
          'content-length': String(photo.bytes.length),
          'x-content-type-options': 'nosniff',
          'content-security-policy': "default-src 'none'; sandbox",
          'content-disposition': 'inline',
        },
      }),
    };
  },
);
