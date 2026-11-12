import type { Metadata } from 'next';
import { BrandLockup } from '@/components/brand/brand-lockup';
import { ContactAdmin } from '@/components/states/contact-admin';
import { EmptyState } from '@/components/states/empty-state';
import { ReloadButton } from '@/components/states/reload-button';
import { id } from '@/lib/i18n/id';

export const metadata: Metadata = { title: id.offline.title };

// Served by the service worker when a page cannot be fetched. It is precached, so it must not
// depend on any data or on the user being signed in.
export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6">
      <BrandLockup size="md" align="center" />
      <EmptyState
        scene="offline"
        title={id.offline.title}
        body={id.offline.body}
        action={<ReloadButton />}
      />
      <ContactAdmin />
    </main>
  );
}
