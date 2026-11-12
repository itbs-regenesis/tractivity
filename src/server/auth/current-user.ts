import { cookies } from 'next/headers';
import { forbidden, redirect } from 'next/navigation';
import type { UserRole } from '@/domain/enums';
import { getDb } from '../db/client';
import { isDatabaseDown } from '../db/errors';
import { resolveSession, SESSION_COOKIE, type SessionUser } from './sessions';

/** The signed in user for this page request, or null. Server components only. */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const resolved = await resolveSession(getDb(), token, new Date());
  return resolved?.user ?? null;
}

export { isDatabaseDown };

async function currentUserOrOutage(): Promise<SessionUser | null> {
  try {
    return await getCurrentUser();
  } catch (error) {
    if (isDatabaseDown(error)) redirect('/gangguan');
    throw error;
  }
}

/** BAs have their own app; Manager and SPV share the dashboard. */
export const homeFor = (role: UserRole): string => (role === 'BA' ? '/ba' : '/dasbor');

/** Where a user who has not finished account setup must go first, or null. */
export function setupStepFor(user: SessionUser): string | null {
  if (user.mustChangePassword) return '/ganti-sandi';
  if (user.needsTotpSetup) return '/aktifkan-2fa';
  return null;
}

/**
 * Page level guard. Call it in every protected layout AND page: layouts are not re-rendered on
 * client navigation, so a layout alone is not a guarantee. (The API enforces access on its own;
 * this only decides what the person sees.)
 */
export async function requireUser(roles?: readonly UserRole[]): Promise<SessionUser> {
  const user = await currentUserOrOutage();
  if (!user) redirect('/login');
  const setup = setupStepFor(user);
  if (setup) redirect(setup);
  // another role's page: a clear 403 page with a button home, not a silent redirect
  // the Superadmin may open everything a Manager may open (D125)
  const allowed = roles?.includes('MANAGER') ? [...roles, 'SUPERADMIN'] : roles;
  if (allowed && !allowed.includes(user.role)) forbidden();
  return user;
}
