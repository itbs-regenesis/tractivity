import { previewBody, previewDto } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import { previewClassChange } from '@/server/services/classification';

export const POST = route(
  {
    method: 'POST',
    path: '/classification/preview',
    access: MANAGER_ONLY,
    tag: 'Classification',
    summary:
      'Dry run: which stores would change class if a rule or a class were saved like this (writes nothing)',
    body: previewBody,
    response: previewDto,
  },
  async ({ db, body, now }) => ({ data: await previewClassChange(db, now, body) }),
);
