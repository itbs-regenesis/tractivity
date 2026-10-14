import postgres from 'postgres';
import { hashPassword } from '../../src/server/auth/passwords';
import { createDb } from '../../src/server/db/client';
import { newId } from '../../src/server/db/ids';
import { seedBase } from '../../src/server/seed/base';
import { NEW_PASSWORD, ORIGIN, SETTLED_ACCOUNTS } from './auth-helpers';

/**
 * Before the browser tests: load the demo data through the app's own seed (it also puts the demo
 * accounts back to their known password with a forced change), and clear leftovers of earlier
 * runs that would change behavior (sign in throttling, yesterday's outlet choices).
 * Needs the development database to be running and migrated (pnpm dev:up, pnpm db:migrate).
 */
/**
 * The first request to each page and API route of a freshly started server is slow (modules load,
 * the database pool connects). Without this the first test of a run sometimes timed out. Signed
 * in requests walk the screens once; their answers do not matter, only that the code has run.
 */
async function warmUp(): Promise<void> {
  const headers = {
    origin: ORIGIN,
    'x-requested-with': 'uriage-sales',
    'content-type': 'application/json',
  };
  const signIn = async (username: string, ip: string) => {
    const response = await fetch(`${ORIGIN}/api/v1/auth/login`, {
      method: 'POST',
      headers: { ...headers, 'x-forwarded-for': ip },
      body: JSON.stringify({ username, password: NEW_PASSWORD }),
    });
    return response.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ');
  };
  const walk = async (cookie: string, paths: string[]) => {
    for (const path of paths) {
      await fetch(`${ORIGIN}${path}`, { headers: { cookie }, redirect: 'manual' }).catch(
        () => undefined,
      );
    }
  };
  await walk('', ['/login', '/api/ready']);
  const ba = await signIn('e2eba1', '10.250.250.1');
  await walk(ba, [
    '/ba',
    '/ba/jual',
    '/ba/stok',
    '/ba/riwayat',
    '/ba/outlet',
    '/ba/akun',
    '/api/v1/stock',
    '/api/v1/sales/catalog',
    '/api/v1/sales',
    '/api/v1/outlets',
  ]);
  const spv = await signIn('spv1', '10.250.250.2');
  await walk(spv, ['/spv', '/spv/master', '/api/v1/products', '/api/v1/users', '/api/v1/sales']);
}

export default async function globalSetup() {
  // workers start after this and inherit the run id (see accountsFor in auth-helpers)
  const runId = Date.now().toString(36);
  process.env.E2E_RUN_ID = runId;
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
    // Extra accounts for the sales flows, so they never share an outlet choice with other tests.
    for (const username of ['e2eba1', 'e2eba2']) {
      await sql`insert into users (id, username, full_name, role, password_hash, must_change_password)
        values (${newId()}, ${username}, ${`Penjual Uji ${username}`}, 'sales', ${settledHash}, false)
        on conflict (username) do update
          set password_hash = ${settledHash}, must_change_password = false, is_active = true`;
    }
    // one fresh BA per run for the home and targets flows; earlier ones stop being listed
    await sql`update users set is_active = false where username like 'e2eh%' or username like 'e2er%'`;
    for (const [prefix, suffix] of [
      ['e2eh', 'm'],
      ['e2eh', 'd'],
      ['e2er', 'm'],
      ['e2er', 'd'],
    ] as const) {
      const username = `${prefix}${runId}${suffix}`;
      await sql`insert into users (id, username, full_name, role, password_hash, must_change_password)
        values (${newId()}, ${username}, ${`Penjual Uji ${username}`}, 'sales', ${settledHash}, false)`;
    }
    await sql`update outlets set is_active = false where code like 'E2E%'`;
    // a clean slate for the targets flow: no target for the extra accounts
    await sql`delete from sales_targets where user_id in (select id from users where username like 'e2e%')`;
    await sql`delete from login_attempts`;
    await sql`update sessions set revoked_at = now() where revoked_at is null`;
    await sql`delete from outlet_sessions
      where user_id in (select id from users where username like 'ba%' or username like 'spv%' or username like 'e2e%')`;
    await warmUp();
  } catch (error) {
    throw new Error(
      `e2e setup could not prepare the database at ${new URL(url).host}. Start it with "pnpm dev:up" and apply migrations with "pnpm db:migrate". Cause: ${String(error)}`,
    );
  } finally {
    await sql.end({ timeout: 5 });
  }
}
