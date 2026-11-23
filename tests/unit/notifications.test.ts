import { describe, expect, it } from 'vitest';
import {
  clockMinutes,
  closeDue,
  expectedToWork,
  isNotificationKind,
  jakartaMinutes,
  kindsForRole,
  lateDue,
  reminderDue,
} from '@/domain/notifications';

// Jakarta is UTC+7: 01:50 UTC is 08:50 there.
const at = (hhmmJakarta: string) => {
  const [h, m] = hhmmJakarta.split(':').map(Number) as [number, number];
  return new Date(Date.UTC(2026, 10, 16, h - 7, m));
};

describe('clock helpers', () => {
  it('reads shift times with a dot or a colon', () => {
    expect(clockMinutes('08.00')).toBe(480);
    expect(clockMinutes('22:30')).toBe(1350);
  });

  it('gives Jakarta minutes across midnight UTC', () => {
    expect(jakartaMinutes(new Date('2026-11-16T17:30:00Z'))).toBe(30); // 00:30 the next day
    expect(jakartaMinutes(at('08:00'))).toBe(480);
  });
});

describe('when a reminder is due', () => {
  it('reminds a morning DA only in the ten minutes before 08.00', () => {
    expect(reminderDue(at('07:49'), 'PAGI')).toBe(false);
    expect(reminderDue(at('07:50'), 'PAGI')).toBe(true);
    expect(reminderDue(at('07:59'), 'PAGI')).toBe(true);
    expect(reminderDue(at('08:00'), 'PAGI')).toBe(false);
  });

  it('follows the shift that was chosen', () => {
    expect(reminderDue(at('10:55'), 'MIDDLE')).toBe(true);
    expect(reminderDue(at('10:55'), 'PAGI')).toBe(false);
    expect(reminderDue(at('13:55'), 'SIANG')).toBe(true);
  });

  it('asks to close the day from the end of the shift for half an hour', () => {
    expect(closeDue(at('16:59'), 'PAGI')).toBe(false);
    expect(closeDue(at('17:00'), 'PAGI')).toBe(true);
    expect(closeDue(at('17:29'), 'PAGI')).toBe(true);
    expect(closeDue(at('17:30'), 'PAGI')).toBe(false);
  });

  it('reports a DA who has not started between 30 minutes and two hours after the start', () => {
    expect(lateDue(at('08:29'), 'PAGI')).toBe(false);
    expect(lateDue(at('08:30'), 'PAGI')).toBe(true);
    expect(lateDue(at('09:59'), 'PAGI')).toBe(true);
    expect(lateDue(at('10:00'), 'PAGI')).toBe(false);
  });
});

describe('expectedToWork', () => {
  // 2026-11-16 is a Monday
  const mondays = ['2026-11-09', '2026-11-02', '2026-10-26'];
  const tuesdays = ['2026-11-10', '2026-11-03', '2026-10-27', '2026-10-20'];

  it('expects a DA with little history every day', () => {
    expect(expectedToWork(['2026-11-10'], '2026-11-16')).toBe(true);
    expect(expectedToWork([], '2026-11-16')).toBe(true);
  });

  it('does not expect a DA who never works on that weekday', () => {
    expect(expectedToWork(tuesdays, '2026-11-16')).toBe(false);
  });

  it('expects a DA who worked that weekday before', () => {
    expect(expectedToWork([...mondays, ...tuesdays], '2026-11-16')).toBe(true);
  });
});

describe('kinds', () => {
  it('gives each role its own list and never the test', () => {
    expect(kindsForRole('BA')).toEqual(['SHIFT_REMINDER', 'CLOSE_REMINDER']);
    expect(kindsForRole('SPV')).toEqual(['BA_NOT_STARTED', 'ATTENTION', 'LOW_SCORECARD']);
    expect(kindsForRole('MANAGER')).toEqual(kindsForRole('SPV'));
  });

  it('recognises only known kinds', () => {
    expect(isNotificationKind('ATTENTION')).toBe(true);
    expect(isNotificationKind('HACK')).toBe(false);
  });
});
