import { page } from '@/lib/api-schemas';
import { passkeyDto } from '@/lib/api-schemas-auth';
import { listPasskeys } from '@/server/auth/passkeys';
import { route } from '@/server/http/api';

export const GET = route(
  {
    method: 'GET',
    path: '/auth/passkeys',
    access: 'any',
    tag: 'Auth',
    summary: 'Own devices that sign in with a fingerprint or face',
    response: page(passkeyDto),
  },
  async ({ db, user }) => {
    const items = await listPasskeys(db, user.id);
    return {
      data: {
        items: items.map((p) => ({
          ...p,
          createdAt: p.createdAt.toISOString(),
          lastUsedAt: p.lastUsedAt ? p.lastUsedAt.toISOString() : null,
        })),
        nextCursor: null,
      },
    };
  },
);
