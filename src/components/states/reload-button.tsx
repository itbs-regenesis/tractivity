'use client';

import { Button } from '@/components/ui/button';
import { id } from '@/lib/i18n/id';

export function ReloadButton() {
  return (
    <Button type="button" onClick={() => window.location.reload()}>
      {id.common.retry}
    </Button>
  );
}
