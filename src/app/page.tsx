import { redirect } from 'next/navigation';
import { getCurrentUser, homeFor, setupStepFor } from '@/server/auth/current-user';

// The entry point: everyone is sent to where they belong.
export default async function EntryPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  redirect(setupStepFor(user) ?? homeFor(user.role));
}
