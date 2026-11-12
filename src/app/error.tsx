'use client';

import { ErrorPanel } from '@/components/states/error-panel';
import { id as t } from '@/lib/i18n/id';

/** The last resort inside the root layout. The digest is the code that appears in the server log. */
export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorPanel
      scene="error"
      title={t.errorPages.errorTitle}
      body={t.errorPages.errorBody}
      primary={{ href: '/', label: t.errorPages.home }}
      onRetry={reset}
      code={error.digest}
      contact
    />
  );
}
