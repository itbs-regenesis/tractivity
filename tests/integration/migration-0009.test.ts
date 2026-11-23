import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createScratchDatabase, type ScratchDatabase } from './scratch-migration';

/**
 * Revision 8, R3: the username format widens to allow an email address, and the passkey tables
 * appear. Both must be safe on a database that already holds accounts.
 */
let scratch: ScratchDatabase;
const ID = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`;

beforeAll(async () => {
  scratch = await createScratchDatabase('passkeys', '0008_revision_8_naming_layer');
});
afterAll(async () => {
  await scratch.dispose();
});

describe('migration 0009 passkeys and usernames', () => {
  it('keeps every existing account and lets an email address become a username', async () => {
    const { sql } = scratch;
    await sql`insert into users (id, username, full_name, role, password_hash) values
      (${ID(1)}, 'bobi.sakadewo', 'Bobi Sakadewo', 'BA', 'x'),
      (${ID(2)}, 'dominico.adityo', 'Dominico Adityo', 'MANAGER', 'x')`;
    // before: an email address is not a valid username
    await expect(
      sql`update users set username = 'dominico@regenesis.co.id' where id = ${ID(2)}`,
    ).rejects.toThrow(/users_username_format_chk/);

    await scratch.migrateToLatest();

    const rows = await sql`select username from users order by username`;
    expect(rows.map((r) => r.username)).toEqual(['bobi.sakadewo', 'dominico.adityo']);
    await sql`update users set username = 'dominico@regenesis.co.id' where id = ${ID(2)}`;
    await expect(sql`update users set username = 'two words' where id = ${ID(2)}`).rejects.toThrow(
      /users_username_format_chk/,
    );
    await expect(sql`update users set username = 'ab' where id = ${ID(2)}`).rejects.toThrow(
      /users_username_format_chk/,
    );
  });

  it('creates the passkey tables, empty, with unique credential ids and a revoke column', async () => {
    const { sql } = scratch;
    expect((await sql`select count(*)::int as n from passkeys`)[0]?.n).toBe(0);
    await sql`insert into passkeys (id, user_id, credential_id, public_key, device_label)
      values (${ID(10)}, ${ID(1)}, 'cred-1', 'key', 'Tablet')`;
    await expect(
      sql`insert into passkeys (id, user_id, credential_id, public_key, device_label)
        values (${ID(11)}, ${ID(1)}, 'cred-1', 'key', 'Tablet 2')`,
    ).rejects.toThrow(/passkeys_credential_id_key/);
    const [row] = await sql`select counter, revoked_at, device_type from passkeys`;
    expect(row).toMatchObject({ revoked_at: null, device_type: 'singleDevice' });
    expect((await sql`select count(*)::int as n from webauthn_challenges`)[0]?.n).toBe(0);
  });
});
