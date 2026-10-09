/** Password policy (section 10): at least 10 characters and not trivially guessable. */

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 128;

export type PasswordProblem =
  | 'too_short'
  | 'too_long'
  | 'common'
  | 'contains_username'
  | 'repetitive';

// A small deny list of passwords that meet the length rule but are among the most guessed.
const COMMON = new Set([
  '1234567890',
  '0123456789',
  '12345678910',
  'password12',
  'password123',
  'password1234',
  'passw0rd123',
  'qwertyuiop',
  'qwerty12345',
  'qwerty123456',
  'abcdefghij',
  'abcd123456',
  'iloveyou12',
  'welcome123',
  'admin12345',
  'administrator',
  'letmein1234',
  'uriage1234',
  'uriage12345',
  'guardian123',
  'regenesis123',
  'katasandi123',
  'sandi123456',
]);

export function checkPassword(password: string, username?: string): PasswordProblem | null {
  if (password.length < MIN_PASSWORD_LENGTH) return 'too_short';
  if (password.length > MAX_PASSWORD_LENGTH) return 'too_long';
  const lower = password.toLowerCase();
  if (COMMON.has(lower)) return 'common';
  if (username && username.length >= 3 && lower.includes(username.toLowerCase())) {
    return 'contains_username';
  }
  if (new Set(lower).size <= 2) return 'repetitive';
  return null;
}
