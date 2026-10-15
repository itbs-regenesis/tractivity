import type { Metadata } from 'next';
import { StockOverview } from '@/components/stock/stock-overview';
import { id } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: id.stock.title };

export default async function Page() {
  await requireUser('spv');
  return <StockOverview />;
}
