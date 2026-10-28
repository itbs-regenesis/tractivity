import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';

export type HandoverInput = {
  fullName: string;
  username: string;
  temporaryPassword: string;
  role: 'MANAGER' | 'SPV' | 'BA';
  /** The address people open, e.g. "https://tracker.example.com". */
  origin: string;
};

/** The message an owner sends to the person who gets the account. Plain text, ready to paste. */
export function handoverText(input: HandoverInput): string {
  const ba = input.role === 'BA';
  const lines = [
    fill(ba ? t.handover.greetingBa : t.handover.greetingStaff, { name: input.fullName }),
    fill(t.handover.intro, { app: t.app.name }),
    '',
    fill(t.handover.address, { url: `${input.origin.replace(/\/$/, '')}/login` }),
    fill(t.handover.username, { username: input.username }),
    fill(t.handover.password, { password: input.temporaryPassword }),
    '',
    ba ? t.handover.changeBa : t.handover.changeStaff,
  ];
  if (!ba) lines.push(t.handover.twoFactor);
  return lines.join('\n');
}

/**
 * A cell that a spreadsheet would read as a formula gets a leading apostrophe, so a value like
 * "=cmd()" is shown as text. Generated passwords can start with any of these characters.
 */
export function safeCell(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

const quote = (value: string): string => `"${value.replace(/"/g, '""')}"`;

/** The new accounts and their temporary passwords as CSV (UTF-8 with BOM so Excel reads it). */
export function credentialsCsv(
  rows: Array<{ username: string; temporaryPassword: string }>,
): string {
  const lines = [
    t.handover.csvHeaders.map(quote).join(','),
    ...rows.map((r) =>
      [quote(safeCell(r.username)), quote(safeCell(r.temporaryPassword))].join(','),
    ),
  ];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
