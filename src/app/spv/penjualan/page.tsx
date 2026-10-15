import type { Metadata } from 'next';
import { SalesBrowser } from '@/components/sales-admin/sales-browser';
import { id } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: id.salesBrowser.title };

export default async function Page() {
  await requireUser('spv');
  return <SalesBrowser />;
}
