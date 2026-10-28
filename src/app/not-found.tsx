import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { ErrorPanel } from '@/components/states/error-panel';
import { id as t } from '@/lib/i18n/id';
import { homeLink } from '@/server/auth/home-link';

export const metadata: Metadata = { title: t.errorPages.notFoundTitle };

export default async function NotFound() {
  const primary = await homeLink();
  const code = (await headers()).get('x-request-id');
  return (
    <ErrorPanel
      scene="search"
      title={t.errorPages.notFoundTitle}
      body={t.errorPages.notFoundBody}
      primary={primary}
      code={code}
    />
  );
}
