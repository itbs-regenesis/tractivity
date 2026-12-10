import type { Metadata } from 'next';
import { EventCalendar } from '@/components/events/event-calendar';
import { businessDateOf } from '@/domain/dates';
import { idEvents as e } from '@/lib/i18n/id-events';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: e.title };

export default async function DashCalendarPage() {
  await requireUser(['MANAGER', 'SPV']);
  // the dashboard has no top bar or bottom bar on a laptop, so the month may be taller there
  return (
    <EventCalendar
      today={businessDateOf(new Date())}
      hint={e.staffHint}
      className="lg:min-h-[calc(100dvh-4rem)]"
    />
  );
}
