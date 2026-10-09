import { randomInt } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import { checkPassword } from '@/domain/password';

// argon2id (the library default) with the OWASP minimum profile: 19 MiB, 2 passes, 1 lane.
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false; // a malformed stored hash must never throw into the login flow
  }
}

let dummy: Promise<string> | undefined;
/**
 * A real hash that no password matches. Verifying against it when the user does not exist makes
 * a wrong username cost the same time as a wrong password.
 */
export function dummyHash(): Promise<string> {
  dummy ??= hashPassword(`dummy-${randomInt(1_000_000_000)}-never-used`);
  return dummy;
}

// No look-alike characters (0/O, 1/l/I) so a temporary password can be read out over the phone.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

/** A random temporary password that satisfies the policy. Shown once, then must be changed. */
export function generateTemporaryPassword(username: string): string {
  for (;;) {
    let password = '';
    for (let i = 0; i < 12; i++) password += ALPHABET[randomInt(ALPHABET.length)];
    if (checkPassword(password, username) === null) return password;
  }
}
