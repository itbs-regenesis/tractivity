import { classificationConfigDto } from '@/lib/api-schemas-store';
import { route } from '@/server/http/api';
import { MANAGER_ONLY } from '@/server/http/roles';
import {
  ensureClassificationDefaults,
  getClassificationConfig,
} from '@/server/services/classification';

export const GET = route(
  {
    method: 'GET',
    path: '/classification/config',
    access: MANAGER_ONLY,
    tag: 'Classification',
    summary: 'The measurement variables, the classes and their rules',
    response: classificationConfigDto,
  },
  async ({ db }) => {
    await ensureClassificationDefaults(db);
    return { data: await getClassificationConfig(db) };
  },
);
