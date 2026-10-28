import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { ErrorPanel } from '@/components/states/error-panel';
import { id as t } from '@/lib/i18n/id';
import { homeLink } from '@/server/auth/home-link';

export const metadata: Metadata = { title: t.errorPages.forbiddenTitle };

/** Shown when a signed in person opens a page that belongs to another role. */
export default async function Forbidden() {
  const primary = await homeLink();
  const code = (await headers()).get('x-request-id');
  return (
    <ErrorPanel
      scene="lock"
      title={t.errorPages.forbiddenTitle}
      body={t.errorPages.forbiddenBody}
      primary={primary}
      code={code}
    />
  );
}
