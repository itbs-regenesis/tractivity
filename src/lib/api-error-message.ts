import { fill } from '@/lib/i18n/fill';
import { id } from '@/lib/i18n/id';
import { ApiError } from './api-client';

/**
 * The text to show a person for a failed call. The server already sends an Indonesian message;
 * this adds the more specific wording for password rules and for conflicts, and covers the case
 * where the network was unreachable.
 */
export function describeError(error: unknown): string {
  if (!(error instanceof ApiError)) return id.states.errorBody;
  if (error.status === 0) return id.common.networkError;

  if (error.code === 'WEAK_PASSWORD') {
    const reason = String(error.details.reason ?? '') as keyof typeof id.auth.weak;
    return id.auth.weak[reason] ?? error.message;
  }
  if (error.code === 'FILE_UNREADABLE' || error.code === 'FILE_TYPE_UNSUPPORTED') {
    const reason = String(error.details.reason ?? '');
    return id.fileReasons[reason] ?? error.message;
  }
  if (error.code === 'GUARDIAN_NO_ROWS') return describeNoRows(error.details);
  if (error.code === 'CONFLICT') {
    const key = String(error.details.field ?? '') as keyof typeof id.conflict;
    return id.conflict[key] ?? error.message;
  }
  if (error.code === 'VALIDATION_FAILED') {
    const fields = error.details.fields;
    const first = Array.isArray(fields)
      ? (fields[0] as { message?: string } | undefined)
      : undefined;
    const text = first?.message
      ? id.validation[first.message as keyof typeof id.validation]
      : undefined;
    if (text) return text;
  }
  return error.message || id.states.errorBody;
}

/** What was looked for in a Guardian file that gave no usable line, in words a Manager can act on. */
function describeNoRows(details: Record<string, unknown>): string {
  const months = Array.isArray(details.monthsFound) ? (details.monthsFound as string[]) : [];
  const outside = Number(details.outsideMonth ?? 0);
  const problems = (details.problems ?? {}) as Record<string, number>;
  const parts: string[] = [
    fill(id.noRows.looked, {
      month: String(details.month ?? ''),
      line: String(details.headerLine ?? ''),
      lines: String(details.lines ?? 0),
    }),
  ];
  if (outside > 0 && months.length > 0) {
    parts.push(fill(id.noRows.otherMonths, { n: String(outside), months: months.join(', ') }));
  }
  const reasons = Object.entries(problems).map(
    ([reason, n]) => `${n} baris ${id.noRows.reason[reason] ?? reason}`,
  );
  if (reasons.length > 0) parts.push(fill(id.noRows.problems, { list: reasons.join(', ') }));
  parts.push(id.noRows.advice);
  return parts.join(' ');
}
