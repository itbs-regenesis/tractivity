import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { UserRole } from '@/domain/enums';
import { getDb } from '../db/client';
import { getActiveOutlet } from '../services/outlet-session';
import { resolveSession, SESSION_COOKIE, type SessionUser } from './sessions';

/** The signed in user for this page request, or null. Server components only. */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const resolved = await resolveSession(getDb(), token, new Date());
  return resolved?.user ?? null;
}

export const homeFor = (role: UserRole) => (role === 'spv' ? '/spv' : '/ba');

/**
 * Page level guard. Call it in every protected layout AND page: layouts are not re-rendered on
 * client navigation, so a layout alone is not a guarantee. (The API enforces access on its own;
 * this only decides what the person sees.)
 */
export async function requireUser(role?: UserRole): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (user.mustChangePassword) redirect('/ganti-sandi');
  if (role && user.role !== role) redirect(homeFor(user.role));
  return user;
}

/** A BA must have chosen an outlet today before using the screens that need one. */
export async function requireActiveOutlet(user: SessionUser) {
  const active = await getActiveOutlet(getDb(), user.id, new Date());
  if (!active) redirect('/ba/outlet');
  return active;
}
