// Switches two factor off for one account, for a Manager who lost the phone and the recovery
// codes. The user is signed out everywhere and enrols again at the next sign in.
//   pnpm user:reset-2fa -- --username budi
import { eq } from 'drizzle-orm';
import postgres from 'postgres';
import { resetTwoFactor } from '../src/server/auth/two-factor';
import { createDb } from '../src/server/db/client';
import { users } from '../src/server/db/schema';

const index = process.argv.indexOf('--username');
const username = index >= 0 ? (process.argv[index + 1] ?? '').trim().toLowerCase() : '';
const url = process.env.DATABASE_URL;
if (!url || !username) {
  process.stderr.write('user:reset-2fa: pass --username and set DATABASE_URL\n');
  process.exit(1);
}

const sql = postgres(url, { max: 2, onnotice: () => {} });
try {
  const db = createDb(sql);
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.username, username));
  if (!user) {
    process.stderr.write(`user:reset-2fa: no account named ${username}\n`);
    process.exit(1);
  }
  await db.transaction((tx) =>
    resetTwoFactor(tx, { requestId: 'cli', ip: null, actorUserId: null }, user.id, new Date()),
  );
  process.stdout.write(`user:reset-2fa: two factor reset for ${username}\n`);
} finally {
  await sql.end({ timeout: 5 });
}
