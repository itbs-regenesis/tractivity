// The accounts of the launch (R13). Plan by default; --apply changes the data. Safe to run again.
//   pnpm launch:accounts                                      shows the plan, changes nothing
//   pnpm launch:accounts -- --apply [--credentials-out secrets/akun-launch.csv]
// Options:
//   --spv-name "Sigit Pratomo"   the real name of the SPV (default). The only SPV account is found by
//                                its role, whatever its login is now, and renamed (name and login)
//   --adopt super-administrator  the owner's own Manager account becomes Andiar Rinanda Agastya
//                                (name and login), so the owner is one account and not two
//   --deactivate-da              switch the five DA off until their start date (sessions end)
//   --activate-da                switch them on again for the first week of December
// Names and logins change through the same services as the Pengguna page: sessions end, every change
// is audited, passwords and history stay with the account. Nothing is deleted. Temporary passwords of
// accounts that had to be created are printed once and, with --credentials-out, written to a file
// (mode 0600, belongs in secrets/, never in git). The final table never shows a password.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';
import { createDb } from '../src/server/db/client';
import { runLaunchAccounts } from '../src/server/services/launch-accounts';

const flag = (name: string) => process.argv.includes(`--${name}`);
function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  const value = index >= 0 ? process.argv[index + 1] : undefined;
  return value && !value.startsWith('--') ? value : undefined;
}
const out = (line = '') => process.stdout.write(`${line}\n`);
function fail(message: string): never {
  process.stderr.write(`launch:accounts: ${message}\n`);
  process.exit(1);
}

const url = process.env.DATABASE_URL;
if (!url) fail('DATABASE_URL is not set');
if (flag('deactivate-da') && flag('activate-da'))
  fail('use --deactivate-da or --activate-da, not both');

const client = postgres(url, { max: 2, onnotice: () => {} });
try {
  const apply = flag('apply');
  out(
    apply
      ? 'launch:accounts: applying'
      : 'launch:accounts: plan only (add --apply to change the data)',
  );
  const report = await runLaunchAccounts(createDb(client), {
    apply,
    spvName: arg('spv-name'),
    adopt: arg('adopt'),
    deactivateDa: flag('deactivate-da'),
    activateDa: flag('activate-da'),
  });

  out();
  for (const line of report.lines) out(`  ${line}`);

  if (report.problems.length > 0) {
    out('\nProblems (nothing was changed):');
    for (const problem of report.problems) out(`  - ${problem}`);
  }

  if (report.credentials.length > 0) {
    out('\nTemporary passwords (shown once):');
    for (const c of report.credentials)
      out(`  ${c.role.padEnd(10)} ${c.username.padEnd(26)} ${c.password}`);
    const file = arg('credentials-out');
    if (file) {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(
        file,
        [
          'role,username,temporary_password',
          ...report.credentials.map((c) => `${c.role},${c.username},${c.password}`),
        ].join('\n'),
        { encoding: 'utf8', mode: 0o600 },
      );
      out(
        `\nWritten to ${file} (mode 0600). Keep it out of git and delete it once the passwords are handed over.`,
      );
    }
  }

  out('\nAccounts (no passwords):');
  out(`  ${'role'.padEnd(10)} ${'username'.padEnd(28)} ${'active'.padEnd(7)} name`);
  for (const a of report.accounts) {
    out(
      `  ${a.role.padEnd(10)} ${a.username.padEnd(28)} ${(a.active ? 'yes' : 'NO').padEnd(7)} ${a.fullName}`,
    );
  }
  if (!apply && report.problems.length === 0)
    out('\nNothing changed. Run again with --apply when the plan looks right.');
  if (report.problems.length > 0) process.exitCode = 1;
} finally {
  await client.end({ timeout: 5 });
}
