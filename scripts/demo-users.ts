// Creates three demo accounts (Manager, SPV, DA) for presentations. Run it from the server once
// the pilot data is loaded (the DA needs a region to exist).
//   pnpm demo:users                       (DA joins the first active region by name)
//   pnpm demo:users -- --region "JABODETABEK"
// The accounts are ordinary accounts (not flagged as demo data), so pilot:init and purge:dummy
// are not affected. Each one gets a temporary password that is printed once and must be changed
// at the first sign in; the Manager and the SPV then switch on two factor, as everyone does.
// It is idempotent: an account that exists is left alone. Switch the accounts off on the Pengguna
// page when the demo is over.
import postgres from 'postgres';
import { AppError } from '../src/domain/errors';
import { createDb } from '../src/server/db/client';
import { createUser } from '../src/server/services/users';

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const url = process.env.DATABASE_URL;
const regionName = arg('region')?.trim();

function fail(message: string): never {
  process.stderr.write(`demo:users: ${message}\n`);
  process.exit(1);
}
if (!url) fail('DATABASE_URL is not set');

// Usernames allow only a-z 0-9 . _ - (no spaces), so the display name carries the readable form.
const accounts = [
  { username: 'demo.manager', fullName: 'Demo Manager', role: 'MANAGER' as const },
  { username: 'demo.supervisor', fullName: 'Demo Supervisor', role: 'SPV' as const },
  { username: 'demo.ba', fullName: 'Demo DA', role: 'BA' as const },
];

const sql = postgres(url, { max: 2, onnotice: () => {} });
try {
  const db = createDb(sql);
  const context = { requestId: 'demo-users', ip: null, actorUserId: null };
  const actor = { id: 'cli', role: 'MANAGER' as const };

  const regions = regionName
    ? await sql`select id, name from regions where is_active and lower(name) = lower(${regionName})`
    : await sql`select id, name from regions where is_active order by name limit 1`;
  const region = regions[0];
  if (!region) {
    fail(
      regionName
        ? `no active region named "${regionName}"`
        : 'there is no region yet: load the pilot data first (pnpm pilot:init)',
    );
  }

  for (const account of accounts) {
    try {
      const created = await createUser(db, context, actor, {
        username: account.username,
        fullName: account.fullName,
        role: account.role,
        regionId: account.role === 'BA' ? String(region.id) : null,
      });
      const where = account.role === 'BA' ? ` (region ${region.name})` : '';
      process.stdout.write(
        `${account.role.padEnd(8)} ${account.username.padEnd(16)} ${created.temporaryPassword}${where}\n`,
      );
    } catch (error) {
      if (error instanceof AppError && error.code === 'CONFLICT') {
        process.stdout.write(
          `${account.role.padEnd(8)} ${account.username.padEnd(16)} already exists, left alone\n`,
        );
      } else throw error;
    }
  }
  process.stdout.write(
    '\nTemporary passwords are shown once. Each account changes its own at first sign in.\n',
  );
} finally {
  await sql.end({ timeout: 5 });
}
