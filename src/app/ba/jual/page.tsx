import type { Metadata } from 'next';
import { SellScreen } from '@/components/sell/sell-screen';
import { id } from '@/lib/i18n/id';
import { requireActiveOutlet, requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: id.sell.title };

export default async function SellPage() {
  const user = await requireUser('sales');
  const { outlet } = await requireActiveOutlet(user);
  // keyed by outlet: switching outlets starts an empty cart that belongs to the new outlet
  return <SellScreen key={outlet.id} />;
}
