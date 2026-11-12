'use client';

import { ErrorPanel } from '@/components/states/error-panel';
import { id as t } from '@/lib/i18n/id';

/** Only the part of the screen that failed is replaced: the bars and the navigation stay usable. */
export default function SegmentError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorPanel
      page={false}
      scene="error"
      title={t.errorPages.panelErrorTitle}
      body={t.errorPages.panelErrorBody}
      onRetry={reset}
      code={error.digest}
      contact
    />
  );
}
