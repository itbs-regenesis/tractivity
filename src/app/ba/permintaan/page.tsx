import type { Metadata } from 'next';
import { BaRequestsScreen } from '@/components/requests/ba-requests-screen';
import { id } from '@/lib/i18n/id';
import { requireActiveOutlet, requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: id.requests.mine };

export default async function Page() {
  const user = await requireUser('sales');
  const { outlet } = await requireActiveOutlet(user);
  return <BaRequestsScreen key={outlet.id} />;
}
