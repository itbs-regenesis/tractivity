import { readFileSync } from 'node:fs';
import postgres from 'postgres';
import type { UserRole } from '../../src/domain/enums';
import { hashPassword } from '../../src/server/auth/passwords';
import { sealWith } from '../../src/server/auth/secrets';
import { createSession } from '../../src/server/auth/sessions';
import { createDb, type Db } from '../../src/server/db/client';
import { newId } from '../../src/server/db/ids';
import { runMigrations } from '../../src/server/db/migrate';
import { baRegions, outlets, regions, users } from '../../src/server/db/schema';
import { DUMMY_TOTP_SECRET, seedDummy } from '../../src/server/seed/dummy';
import { accountsFor, E2E_PASSWORD, type Project } from './accounts';
import {
  ADMIN_URL,
  ADMIN_URL_IN_E2E_DB,
  APP_DB_URL,
  E2E_APP_SECRET,
  E2E_DB,
  MIGRATOR_DB_URL,
} from './env';

const LOCAL = new Set(['localhost', '127.0.0.1', '::1', '[::1]', 'db']);

async function rebuildDatabase(): Promise<void> {
  for (const url of [ADMIN_URL, APP_DB_URL, MIGRATOR_DB_URL]) {
    if (!LOCAL.has(new URL(url).hostname)) {
      throw new Error('e2e: refusing to rebuild a database that is not on this machine');
    }
  }
  const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  try {
    await admin.unsafe(`DROP DATABASE IF EXISTS ${E2E_DB} WITH (FORCE)`);
    await admin.unsafe(`CREATE DATABASE ${E2E_DB} OWNER tractivity_migrator`);
    await admin.unsafe(`REVOKE ALL ON DATABASE ${E2E_DB} FROM PUBLIC`);
    await admin.unsafe(`GRANT CONNECT ON DATABASE ${E2E_DB} TO tractivity_app`);
  } finally {
    await admin.end({ timeout: 5 });
  }
  const inside = postgres(ADMIN_URL_IN_E2E_DB, { max: 1, onnotice: () => {} });
  try {
    await inside.unsafe(readFileSync('docker/db/init/schema-bootstrap.psql', 'utf8'));
  } finally {
    await inside.end({ timeout: 5 });
  }
  await runMigrations(MIGRATOR_DB_URL);
}

type Person = {
  username: string;
  role: UserRole;
  mustChangePassword?: boolean;
  totp?: boolean;
};

async function createPerson(db: Db, hash: string, person: Person): Promise<string> {
  const id = newId();
  await db.insert(users).values({
    id,
    username: person.username,
    fullName: `Uji ${person.username}`,
    role: person.role,
    passwordHash: hash,
    mustChangePassword: person.mustChangePassword ?? false,
    isActive: true,
    totpSecretEnc: person.totp ? sealWith(E2E_APP_SECRET, DUMMY_TOTP_SECRET) : null,
    totpEnabledAt: person.totp ? new Date() : null,
    isDummy: true,
  });
  if (person.role === 'BA') {
    // a region and two outlets of their own, so no test ever meets another BA's outlet
    const regionId = newId();
    await db
      .insert(regions)
      .values({ id: regionId, name: `Wilayah ${person.username}`, isDummy: true });
    await db.insert(outlets).values(
      [1, 2].map((n) => ({
        id: newId(),
        regionId,
        name: `Outlet ${person.username} ${n}`,
        guardianName: `GUARD ${person.username} ${n}`,
        city: 'Jakarta',
        isDummy: true,
      })),
    );
    await db.insert(baRegions).values({ baId: id, regionId });
  }
  return id;
}

/** Rebuilds the e2e database, loads demo history and creates the accounts the specs sign in with. */
export default async function globalSetup(): Promise<void> {
  process.env.APP_SECRET = E2E_APP_SECRET;
  process.env.APP_URL ??= 'http://127.0.0.1:3100';
  process.env.DATABASE_URL = APP_DB_URL;
  process.env.LOG_LEVEL = 'silent';

  await rebuildDatabase();

  const sql = postgres(APP_DB_URL, { max: 4, onnotice: () => {} });
  try {
    const db = createDb(sql);
    // 21 days of history for the dashboards: sellers, targets, anomalies and a Guardian-free state
    await seedDummy(db, { days: 21, fastPasswords: true });

    const hash = await hashPassword(E2E_PASSWORD);
    const sessions: Record<string, string> = {};
    for (const project of ['mobile', 'desktop'] as Project[]) {
      const a = accountsFor(project);
      const people: Person[] = [
        { username: a.baFlow, role: 'BA' },
        { username: a.baOffline, role: 'BA' },
        { username: a.baView, role: 'BA' },
        { username: a.baForced, role: 'BA', mustChangePassword: true },
        { username: a.baLock, role: 'BA' },
        { username: a.baLive, role: 'BA' },
        { username: a.baCount, role: 'BA' },
        { username: a.baZeroMix, role: 'BA' },
        { username: a.baZeroAll, role: 'BA' },
        { username: a.baQueue, role: 'BA' },
        { username: a.baDeact, role: 'BA' },
        { username: a.baField, role: 'BA' },
        { username: a.baShift, role: 'BA' },
        { username: a.baTags, role: 'BA' },
        { username: a.manager, role: 'MANAGER', totp: true },
        { username: a.superadmin, role: 'SUPERADMIN', totp: true },
        { username: a.spv, role: 'SPV', totp: true },
        { username: a.managerLogin, role: 'MANAGER', totp: true },
        { username: a.managerTrust, role: 'MANAGER', totp: true },
        { username: a.baHandover, role: 'BA' },
        { username: a.spvNew, role: 'SPV', totp: false },
      ];
      for (const person of people) {
        const id = await createPerson(db, hash, person);
        // Accounts that sign in through the form need no ready made session. The forced password and
        // enrolment accounts get one too, so the design screenshots can open those pages.
        const viaForm: string[] = [a.baLock, a.managerLogin, a.managerTrust, a.baQueue];
        if (viaForm.includes(person.username)) continue;
        const { token } = await createSession(db, {
          userId: id,
          userAgent: 'e2e',
          ip: null,
          now: new Date(),
        });
        sessions[person.username] = token;
      }
    }
    // workers are started after this and inherit the environment
    process.env.E2E_SESSIONS = JSON.stringify(sessions);
  } finally {
    await sql.end({ timeout: 5 });
  }
}
