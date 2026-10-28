import { id as t } from '@/lib/i18n/id';
import { getCurrentUser, homeFor } from './current-user';

/**
 * The main button of an error page: a BA goes to Hari Ini, a Manager or SPV to the dashboard,
 * and somebody who is not signed in to the sign in page. A failure to find out (the database
 * may be the very thing that is down) falls back to the entry page, which sorts it out later.
 */
export async function homeLink(): Promise<{ href: string; label: string }> {
  try {
    const user = await getCurrentUser();
    if (!user) return { href: '/login', label: t.errorPages.signIn };
    return {
      href: homeFor(user.role),
      label: user.role === 'BA' ? t.errorPages.homeBa : t.errorPages.homeStaff,
    };
  } catch {
    return { href: '/', label: t.errorPages.home };
  }
}
