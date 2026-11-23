/**
 * The sign in name of an account (R3.3). Today it is first name dot last name (`bobi.sakadewo`);
 * later the owner changes it by hand to the company email address, so an email address is already a
 * valid username and that change needs no code change.
 *
 * Accepted: letters, digits and `. _ - +`, optionally followed by one `@` and a domain (letters,
 * digits, dots and hyphens, ending in a dot and at least two letters). Case does not matter; the
 * stored form is lower case with no surrounding blanks. 3 to 254 characters.
 */
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 254;

const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._+-]*(@[a-z0-9][a-z0-9.-]*\.[a-z]{2,})?$/;

/** The stored form of a typed username: trimmed and lower case. */
export const normalizeUsername = (typed: string): string => typed.trim().toLowerCase();

/** Whether a typed username may be used for an account. */
export function isValidUsername(typed: string): boolean {
  const username = normalizeUsername(typed);
  return (
    username.length >= USERNAME_MIN &&
    username.length <= USERNAME_MAX &&
    USERNAME_PATTERN.test(username)
  );
}

/** Names that would confuse people or collide with the system, never given to an account. */
const RESERVED = new Set(['admin', 'root', 'system', 'sistem', 'null', 'undefined', 'cli']);

export const isReservedUsername = (typed: string): boolean =>
  RESERVED.has(normalizeUsername(typed));
