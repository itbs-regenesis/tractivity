import { idParams, updateUserBody, userDto } from '@/lib/api-schemas';
import { route } from '@/server/http/api';
import { updateUser } from '@/server/services/users';

export const PATCH = route(
  {
    method: 'PATCH',
    path: '/users/{id}',
    access: 'spv',
    tag: 'Users',
    summary: 'Edit, deactivate or change the role of an account (signs the user out everywhere)',
    params: idParams,
    body: updateUserBody,
    response: userDto,
  },
  async ({ db, now, params, body, context }) => ({
    data: await updateUser(
      db,
      context,
      params.id,
      {
        ...(body.fullName !== undefined && { fullName: body.fullName }),
        ...(body.phone !== undefined && { phone: body.phone }),
        ...(body.isActive !== undefined && { isActive: body.isActive }),
        ...(body.role !== undefined && { role: body.role }),
      },
      now,
    ),
  }),
);
