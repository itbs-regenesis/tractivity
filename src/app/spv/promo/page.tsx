import type { Metadata } from 'next';
import { PromoAdmin } from '@/components/promo/promo-admin';
import { id } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: id.promoAdmin.title };

export default async function Page() {
  await requireUser('spv');
  return <PromoAdmin />;
}
