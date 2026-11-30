// Loads the stores each DA works at (Revision 9, D167) from the owner's coverage sheet ("COVERAGE BA":
// store, area, DA name). Plan by default; --apply writes. Safe to run again.
//   pnpm assign:stores -- --file "Database BA URIAGE AND STORE.xlsx"
//   pnpm assign:stores -- --file "Database BA URIAGE AND STORE.xlsx" --apply
// A DA is found by the username made from the name in the sheet ("BOBI SAKADEWO" is bobi.sakadewo);
// --as "NINO=nino" maps a sheet name to a username by hand (repeat it). A store is found by its
// Guardian name, else by our name. For every DA in the sheet the stores of the sheet REPLACE the
// stores assigned before (the sheet is the list). A DA who is not in the sheet keeps what it has.
// Every change goes through the same service as the Pengguna page and is in the audit log.
import postgres from 'postgres';
import { readStoreListGrid, usernameFor } from '../src/domain/store-list';
import { createDb } from '../src/server/db/client';
import { planWorkplaces, setWorkplaces } from '../src/server/services/workplaces';
import { readSheet } from './lib/history-xlsx';

const flag = (name: string) => process.argv.includes(`--${name}`);
function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  const value = index >= 0 ? process.argv[index + 1] : undefined;
  return value && !value.startsWith('--') ? value : undefined;
}
function args(name: string): string[] {
  const values: string[] = [];
  process.argv.forEach((value, i) => {
    const next = process.argv[i + 1];
    if (value === `--${name}` && next) values.push(next);
  });
  return values;
}
const out = (line = '') => process.stdout.write(`${line}\n`);
function fail(message: string): never {
  process.stderr.write(`assign:stores: ${message}\n`);
  process.exit(1);
}

const url = process.env.DATABASE_URL;
if (!url) fail('DATABASE_URL is not set');
const file = arg('file');
if (!file) fail('give --file "<coverage workbook>.xlsx"');
const sheetName = arg('sheet') ?? 'COVERAGE BA';
const manual = new Map<string, string>();
for (const pair of args('as')) {
  const [name, username] = pair.split('=');
  if (!name || !username) fail(`--as expects "NAME=username", got ${pair}`);
  manual.set(name.trim().toUpperCase(), username.trim().toLowerCase());
}
const apply = flag('apply');

const grid = (await readSheet(file, sheetName)).map((row) =>
  row.map((cell) => (cell === null || cell === undefined ? '' : String(cell))),
);
const rows = readStoreListGrid(grid);
if (rows.length === 0) fail(`no store rows found in the sheet "${sheetName}"`);

const client = postgres(url, { max: 2, onnotice: () => {} });
try {
  const db = createDb(client);
  const plan = await planWorkplaces(
    db,
    rows,
    (name) => manual.get(name.trim().toUpperCase()) ?? usernameFor(name),
  );
  out(
    apply ? 'assign:stores: applying' : 'assign:stores: plan only (add --apply to change the data)',
  );
  let problems = 0;
  for (const da of plan.das) {
    const who = da.baId ? `${da.username} (${da.fullName})` : `${da.username}: NO SUCH ACTIVE DA`;
    out(`\n${da.sheetName} -> ${who}`);
    out(
      `  ${da.outletIds.length} store(s) found, ${da.current} assigned now${da.unchanged ? ', unchanged' : ''}`,
    );
    for (const store of da.stores) {
      out(`    ${da.unknownStores.includes(store) ? 'NOT FOUND ' : ''}${store}`);
    }
    if (!da.baId || da.unknownStores.length > 0) problems++;
  }
  if (plan.notInSheet.length > 0) {
    out('\nActive DA not in the sheet (left as they are):');
    for (const p of plan.notInSheet) {
      out(`  ${p.username} (${p.fullName}): ${p.current} store(s) assigned now`);
    }
  }
  if (problems > 0) {
    out(
      `\n${problems} problem(s): a DA or a store of the sheet is not in the database. Nothing was changed.`,
    );
    out('Fix the names (or use --as "SHEET NAME=username"), then run again.');
    process.exitCode = 1;
  } else if (!apply) {
    out('\nNothing changed. Run again with --apply when the plan looks right.');
  } else {
    const context = { requestId: 'assign-stores', ip: null, actorUserId: null };
    const actor = { id: 'cli', role: 'SUPERADMIN' as const };
    for (const da of plan.das) {
      if (!da.baId || da.unchanged) continue;
      await setWorkplaces(db, context, actor, da.baId, da.outletIds);
      out(`  ${da.username}: ${da.outletIds.length} store(s) assigned`);
    }
    out('\nDone. Check the Pengguna page, column "Toko kerja".');
  }
} finally {
  await client.end({ timeout: 5 });
}
