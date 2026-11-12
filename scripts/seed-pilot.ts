// SEED 1, for the pilot test and QA (D137): the people and the test material in one command.
//   pnpm seed:pilot                       shows the plan (changes nothing)
//   pnpm seed:pilot -- --apply [--credentials-out secrets/akun-pilot-qa.csv] [--promote USERNAME]
// It runs `pilot:update` (SPV rename, Sekti, Dominico Adityo, Superadmin, test accounts and the
// UJI SISTEM stores) and then `seed:qa` (work days, sales, Data Traffic, stock visits, scorecards,
// the delivery and transfer records). Everything it adds for testing is flagged demo data, so
// `pnpm seed:production` removes it. Real people (Sekti, Dominico, the Superadmin) are not flagged.
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const run = (script: string, extra: string[]) =>
  spawnSync(process.execPath, ['--env-file-if-exists=.env', '--import', 'tsx', script, ...extra], {
    stdio: 'inherit',
  }).status ?? 1;

const first = run('scripts/pilot-update.ts', args);
if (first !== 0) process.exit(first);
if (args.includes('--apply')) process.exit(run('scripts/seed-qa.ts', []));
process.stdout.write('\nPlan only: seed:qa runs after --apply.\n');
