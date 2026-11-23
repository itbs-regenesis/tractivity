// Read only preview of the history import plan: no database. The full importer is
// scripts/import-history.ts and builds on the same planners.
//   pnpm tsx scripts/history-preview.ts --da "<file>.xlsx" --spv "<file>.xlsx" --maps data-history/prep
//     [--exclude-da 7,8] [--out report.md]
import { writeFileSync } from 'node:fs';
import { planDaHistory } from '../src/domain/history/da';
import { planSpvHistory } from '../src/domain/history/spv';
import { parseRowList, readMaps, readSheet, renderPlans } from './lib/history-xlsx';

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const daFile = arg('da');
const spvFile = arg('spv');
const mapsDir = arg('maps');
if (!daFile || !spvFile || !mapsDir) {
  process.stderr.write(
    'usage: --da <file.xlsx> --spv <file.xlsx> --maps <dir> [--exclude-da 7,8] [--out <file.md>]\n',
  );
  process.exit(1);
}
const maps = readMaps(mapsDir);
const da = planDaHistory(await readSheet(daFile, 'Form responses 1'), maps, {
  excludeRows: parseRowList(arg('exclude-da')),
});
const spv = planSpvHistory(await readSheet(spvFile, 'Form responses 1'), maps);
const lines = ['# Pratinjau impor history (tanpa basis data)', '', ...renderPlans(da, spv)];
const out = arg('out');
if (out) writeFileSync(out, `${lines.join('\n')}\n`);
process.stdout.write(`${lines.join('\n')}\n`);
