import type { WorkShiftKey } from './enums';

/**
 * The three work shifts a DA picks from when starting the day (D128). The hours are information
 * for the people who read the dashboard, not a rule: the server does not stop a DA who works
 * outside them.
 */
export const WORK_SHIFTS: Record<WorkShiftKey, { label: string; start: string; end: string }> = {
  PAGI: { label: 'Pagi', start: '08.00', end: '17.00' },
  MIDDLE: { label: 'Middle', start: '11.00', end: '20.00' },
  SIANG: { label: 'Siang', start: '14.00', end: '22.00' },
};

/** "Pagi (08.00 - 17.00)" */
export function workShiftText(key: WorkShiftKey | null | undefined): string {
  if (!key) return '-';
  const shift = WORK_SHIFTS[key];
  return `${shift.label} (${shift.start} - ${shift.end})`;
}
