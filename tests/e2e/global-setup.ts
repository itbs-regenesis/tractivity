import postgres from 'postgres';
import { hashPassword } from '../../src/server/auth/passwords';
import { createDb } from '../../src/server/db/client';
import { seedBase } from '../../src/server/seed/base';
import { NEW_PASSWORD, SETTLED_ACCOUNTS } from './auth-helpers';

/**
 * Before the browser tests: load the demo data through the app's own seed (it also puts the demo
 * accounts back to their known password with a forced change), and clear leftovers of earlier
 * runs that would change behavior (sign in throttling, yesterday's outlet choices).
 * Needs the development database to be running and migrated (pnpm dev:up, pnpm db:migrate).
 */
export default async function globalSetup() {
  const url =
    process.env.E2E_DATABASE_URL ?? 'postgres://uriage_app:uriage_app_dev@127.0.0.1:5432/uriage';
  const sql = postgres(url, { max: 2, connect_timeout: 5, onnotice: () => {} });
  try {
    await sql`select 1`;
    await seedBase(createDb(sql));
    // Finish the forced password change once, up front, for the accounts tests share.
    const settledHash = await hashPassword(NEW_PASSWORD);
    await sql`update users set password_hash = ${settledHash}, must_change_password = false
      where username in ${sql(SETTLED_ACCOUNTS)}`;
    await sql`delete from login_attempts`;
    await sql`update sessions set revoked_at = now() where revoked_at is null`;
    await sql`delete from outlet_sessions
      where user_id in (select id from users where username like 'ba%' or username like 'spv%')`;
  } catch (error) {
    throw new Error(
      `e2e setup could not prepare the database at ${new URL(url).host}. Start it with "pnpm dev:up" and apply migrations with "pnpm db:migrate". Cause: ${String(error)}`,
    );
  } finally {
    await sql.end({ timeout: 5 });
  }
}
