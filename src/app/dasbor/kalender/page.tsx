import type { Metadata } from 'next';
import { EventCalendar } from '@/components/events/event-calendar';
import { businessDateOf } from '@/domain/dates';
import { idEvents as e } from '@/lib/i18n/id-events';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: e.title };

export default async function DashCalendarPage() {
  await requireUser(['MANAGER', 'SPV']);
  return <EventCalendar today={businessDateOf(new Date())} hint={e.staffHint} />;
}
