import { idParams, outletDto, updateOutletBody } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { updateOutlet } from '@/server/services/outlets';

export const PATCH = route(
  {
    method: 'PATCH',
    path: '/outlets/{id}',
    access: 'spv',
    tag: 'Outlets',
    summary: 'Edit or deactivate an outlet (the code never changes)',
    params: idParams,
    body: updateOutletBody,
    response: outletDto,
  },
  async ({ db, params, body, context }) => ({
    data: await updateOutlet(db, context, params.id, {
      ...(body.name !== undefined && { name: body.name }),
      ...(body.city !== undefined && { city: body.city }),
      ...(body.address !== undefined && { address: body.address }),
      ...(body.isActive !== undefined && { isActive: body.isActive }),
    }),
  }),
);
