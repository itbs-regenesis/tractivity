// Creates a Manager account. The password must be changed at the first sign in, and two factor
// is set up right after. Use it once to get started, from the server.
//   pnpm manager:create -- --username budi --name "Budi Santoso" [--password "..."] [--email a@b.id]
// Without arguments it reads INITIAL_MANAGER_USERNAME, INITIAL_MANAGER_NAME and
// INITIAL_MANAGER_PASSWORD from the environment. Without a password one is generated and printed.
import postgres from 'postgres';
import { AppError } from '../src/domain/errors';
import { checkPassword } from '../src/domain/password';
import { createDb } from '../src/server/db/client';
import { createUser } from '../src/server/services/users';

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const username = (arg('username') ?? process.env.INITIAL_MANAGER_USERNAME ?? '')
  .trim()
  .toLowerCase();
const fullName = (arg('name') ?? process.env.INITIAL_MANAGER_NAME ?? '').trim();
const password = arg('password') ?? (process.env.INITIAL_MANAGER_PASSWORD || undefined);
const email = arg('email')?.trim().toLowerCase();
const url = process.env.DATABASE_URL;

function fail(message: string): never {
  process.stderr.write(`manager:create: ${message}\n`);
  process.exit(1);
}

if (!url) fail('DATABASE_URL is not set');
if (!/^[a-z0-9._-]{3,32}$/.test(username))
  fail('--username must be 3 to 32 characters: a-z 0-9 . _ -');
if (fullName.length < 2) fail('--name is required');
if (password && checkPassword(password, username))
  fail('the password is too weak (10+ characters, not common)');

const sql = postgres(url, { max: 2, onnotice: () => {} });
try {
  const result = await createUser(
    createDb(sql),
    { requestId: 'cli', ip: null, actorUserId: null },
    { id: 'cli', role: 'MANAGER' },
    { username, fullName, email: email ?? null, role: 'MANAGER' },
    password ? { password } : {},
  );
  process.stdout.write(`manager:create: created ${result.user.username}\n`);
  if (!password) process.stdout.write(`temporary password: ${result.temporaryPassword}\n`);
  process.stdout.write('Sign in, then change the password and switch on two factor.\n');
} catch (error) {
  if (error instanceof AppError && error.code === 'CONFLICT') fail(`${username} already exists`);
  throw error;
} finally {
  await sql.end({ timeout: 5 });
}
