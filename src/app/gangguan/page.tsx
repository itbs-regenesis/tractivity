import type { Metadata } from 'next';
import { OutagePanel } from '@/components/states/outage-panel';
import { id as t } from '@/lib/i18n/id';

export const metadata: Metadata = { title: t.errorPages.unavailableTitle };
export const dynamic = 'force-dynamic';

export default function OutagePage() {
  return <OutagePanel />;
}
