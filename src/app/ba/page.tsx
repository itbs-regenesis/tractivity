import { House } from 'lucide-react';
import type { Metadata } from 'next';
import { EmptyState } from '@/components/states/empty-state';
import { id } from '@/lib/i18n/id';

export const metadata: Metadata = { title: id.shell.ba.homeTitle };

export default function BaHomePage() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold tracking-tight">{id.shell.ba.homeTitle}</h1>
      <EmptyState icon={House} title={id.shell.ba.emptyTitle} body={id.shell.ba.emptyBody} />
    </>
  );
}
