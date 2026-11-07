import type { Metadata } from 'next';
import { ExportScreen } from '@/components/dash/export-screen';
import { businessDateOf } from '@/domain/dates';
import { idExport } from '@/lib/i18n/id-export';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: idExport.page.title };

export default async function Page() {
  await requireUser(['MANAGER']);
  return <ExportScreen today={businessDateOf(new Date())} />;
}
