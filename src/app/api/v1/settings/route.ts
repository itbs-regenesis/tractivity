import { settingsDto, updateSettingsBody } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { MANAGER_ONLY, STAFF } from '@/server/http/roles';
import { getSettings, updateSettings } from '@/server/services/settings';

export const GET = route(
  {
    method: 'GET',
    path: '/settings',
    access: STAFF,
    tag: 'Settings',
    summary: 'Effective system settings',
    response: settingsDto,
  },
  async ({ db }) => ({ data: await getSettings(db) }),
);

export const PATCH = route(
  {
    method: 'PATCH',
    path: '/settings',
    access: MANAGER_ONLY,
    tag: 'Settings',
    summary: 'Change system settings (status colour thresholds, limits, anomaly thresholds)',
    body: updateSettingsBody,
    response: settingsDto,
  },
  async ({ db, body, context, user }) => ({
    data: await updateSettings(db, context, body, user.role),
  }),
);
