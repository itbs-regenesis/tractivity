import type { Metadata } from 'next';
import { ErrorPanel } from '@/components/states/error-panel';
import { id as t } from '@/lib/i18n/id';

export const metadata: Metadata = { title: t.errorPages.maintenanceTitle };

/** What every page request shows while MAINTENANCE=on (the proxy rewrites to it with status 503). */
export default function MaintenancePage() {
  return (
    <ErrorPanel
      scene="service"
      title={t.errorPages.maintenanceTitle}
      body={t.errorPages.maintenanceBody}
      contact
    />
  );
}
