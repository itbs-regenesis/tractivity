/**
 * The customer of a sale: a name and a phone number, or the fact that the customer preferred not
 * to be recorded (D99). Pure functions, shared by the server (which decides) and the DA screen
 * (which only helps the DA fix a typo before sending).
 */

export const CUSTOMER_NAME_MIN = 2;
export const CUSTOMER_NAME_MAX = 80;

/** True for control characters and the zero width or line separator characters. */
function isInvisible(code: number): boolean {
  return (
    code <= 0x1f ||
    code === 0x7f ||
    (code >= 0x200b && code <= 0x200f) ||
    code === 0x2028 ||
    code === 0x2029 ||
    code === 0xfeff
  );
}

/** Squeezes spaces and turns control and zero width characters into spaces before trimming. */
export function normalizeCustomerName(raw: string): string {
  return Array.from(raw, (ch) => (isInvisible(ch.charCodeAt(0)) ? ' ' : ch))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

export function customerNameProblem(name: string): 'too_short' | 'too_long' | null {
  if (name.length < CUSTOMER_NAME_MIN) return 'too_short';
  if (name.length > CUSTOMER_NAME_MAX) return 'too_long';
  return null;
}

/**
 * Turns what a person types into one canonical form, +62 followed by the national number, or
 * returns null when it cannot be a phone number. Accepts 0812-3456-7890, 62 812 3456 7890,
 * +62 (812) 3456 7890, 812... and other countries when they start with a plus sign.
 */
export function normalizePhone(raw: string): string | null {
  const compact = raw.replace(/[\s().-]/g, '');
  if (!/^\+?\d+$/.test(compact)) return null;
  if (compact.startsWith('+')) {
    const digits = compact.slice(1);
    if (digits.startsWith('0')) return null;
    return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  }
  let national: string;
  if (compact.startsWith('62')) national = compact.slice(2);
  else if (compact.startsWith('0')) national = compact.slice(1);
  else national = compact;
  if (national.startsWith('0')) return null;
  return national.length >= 8 && national.length <= 12 ? `+62${national}` : null;
}

export type CustomerInput = { declined: true } | { declined?: false; name: string; phone: string };

/** What a sale records about its customer, after the checks. */
export type CustomerRecord = { declined: true } | { declined: false; name: string; phone: string };

export type CustomerProblem = { field: 'name' | 'phone'; message: string };

/** Cleans a customer entry; returns the record or the first problem. */
export function judgeCustomer(
  input: CustomerInput,
): { ok: true; record: CustomerRecord } | { ok: false; problem: CustomerProblem } {
  if (input.declined) return { ok: true, record: { declined: true } };
  const name = normalizeCustomerName(input.name);
  const nameProblem = customerNameProblem(name);
  if (nameProblem) return { ok: false, problem: { field: 'name', message: nameProblem } };
  const phone = normalizePhone(input.phone);
  if (!phone) return { ok: false, problem: { field: 'phone', message: 'invalid_phone' } };
  return { ok: true, record: { declined: false, name, phone } };
}

/** For people who may see the name but not the number: +62••••••7890. */
export function maskPhone(phone: string): string {
  return phone.length <= 5
    ? phone
    : `${phone.slice(0, 3)}${'•'.repeat(phone.length - 7)}${phone.slice(-4)}`;
}
