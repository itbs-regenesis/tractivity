import type { UserRole, WorkShiftKey } from './enums';
import { WORK_SHIFTS } from './work-shift';

/*
 * The notifications a person can receive (D147). Pure rules only: which kinds exist, who may get
 * them, and when a reminder is due. Sending, storing and the clock live in src/server.
 */

export const NOTIFICATION_KINDS = [
  'SHIFT_REMINDER',
  'CLOSE_REMINDER',
  'BA_NOT_STARTED',
  'ATTENTION',
  'LOW_SCORECARD',
  'TEST',
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

const STAFF_ROLES: readonly UserRole[] = ['MANAGER', 'SPV', 'SUPERADMIN'];

/** Which roles may receive each kind. TEST goes to anyone, to the person who asked for it. */
export const KIND_ROLES: Record<NotificationKind, readonly UserRole[]> = {
  SHIFT_REMINDER: ['BA'],
  CLOSE_REMINDER: ['BA'],
  BA_NOT_STARTED: STAFF_ROLES,
  ATTENTION: STAFF_ROLES,
  LOW_SCORECARD: STAFF_ROLES,
  TEST: ['BA', ...STAFF_ROLES],
};

/** The kinds a person can switch on or off (the test is not a setting). */
export function kindsForRole(role: UserRole): NotificationKind[] {
  return NOTIFICATION_KINDS.filter((kind) => kind !== 'TEST' && KIND_ROLES[kind].includes(role));
}

export function isNotificationKind(value: string): value is NotificationKind {
  return (NOTIFICATION_KINDS as readonly string[]).includes(value);
}

/** Minutes before the start of the shift that the DA is reminded. */
export const REMINDER_LEAD_MINUTES = 10;
/** A DA who has not started this long after the shift began is reported to the supervisors. */
export const LATE_AFTER_MINUTES = 30;
/** ...and only for this long, so a DA who is simply off today is not reported all day. */
export const LATE_UNTIL_MINUTES = 120;
/** The reminder to close the day is sent at the end of the shift and stays due this long. */
export const CLOSE_GRACE_MINUTES = 30;
/** A scorecard below this share of "Ya" answers is reported to the Manager. */
export const LOW_SCORECARD_PERCENT = 50;

const JAKARTA_OFFSET_MINUTES = 7 * 60;

/** Minutes since midnight in Asia/Jakarta (no daylight saving there). */
export function jakartaMinutes(now: Date): number {
  const utc = now.getUTCHours() * 60 + now.getUTCMinutes();
  return (utc + JAKARTA_OFFSET_MINUTES) % (24 * 60);
}

/** "08.00" or "8:00" as minutes since midnight. */
export function clockMinutes(text: string): number {
  const [h, m] = text.split(/[.:]/).map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

const between = (value: number, from: number, to: number) => value >= from && value < to;

/** Sent once during the ten minutes before the shift starts. */
export function reminderDue(now: Date, shift: WorkShiftKey): boolean {
  const start = clockMinutes(WORK_SHIFTS[shift].start);
  return between(jakartaMinutes(now), start - REMINDER_LEAD_MINUTES, start);
}

/** Sent from the end of the shift until the grace time has passed. */
export function closeDue(now: Date, shift: WorkShiftKey): boolean {
  const end = clockMinutes(WORK_SHIFTS[shift].end);
  return between(jakartaMinutes(now), end, end + CLOSE_GRACE_MINUTES);
}

/** The window in which a DA who has not started is reported to the supervisors. */
export function lateDue(now: Date, shift: WorkShiftKey): boolean {
  const start = clockMinutes(WORK_SHIFTS[shift].start);
  return between(jakartaMinutes(now), start + LATE_AFTER_MINUTES, start + LATE_UNTIL_MINUTES);
}

const dayOfWeek = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)).getUTCDay();
};

/**
 * Whether a DA is expected to work today, judged from the last four weeks: a DA who works most
 * weeks but has never worked on this weekday has that day off, and is not reminded. A DA with
 * little history is expected every day (it is better to remind once too often).
 */
export function expectedToWork(recentShiftDates: readonly string[], today: string): boolean {
  if (recentShiftDates.length < 4) return true;
  const weekday = dayOfWeek(today);
  return recentShiftDates.some((date) => dayOfWeek(date) === weekday);
}
