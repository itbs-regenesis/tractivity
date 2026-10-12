import type { Metadata } from 'next';
import { StockScreen } from '@/components/stock/stock-screen';
import { id } from '@/lib/i18n/id';
import { requireActiveOutlet, requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: id.stock.title };

export default async function StockPage() {
  const user = await requireUser('sales');
  const { outlet } = await requireActiveOutlet(user);
  return <StockScreen key={outlet.id} />;
}
