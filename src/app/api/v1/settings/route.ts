import { settingsBody, settingsDto } from '@/lib/api-schemas-admin';
import { route } from '@/server/http/api';
import { readSettings, updateSettings } from '@/server/services/admin';

export const GET = route(
  {
    method: 'GET',
    path: '/settings',
    access: 'spv',
    tag: 'Settings',
    summary: 'Operator settings: void window, thresholds, business name',
    response: settingsDto,
  },
  async ({ db }) => ({ data: await readSettings(db) }),
);

export const PATCH = route(
  {
    method: 'PATCH',
    path: '/settings',
    access: 'spv',
    tag: 'Settings',
    summary: 'Change some operator settings (audited)',
    body: settingsBody,
    response: settingsDto,
  },
  async ({ db, user, body, context }) => ({
    data: await updateSettings(db, context, user.id, body),
  }),
);
