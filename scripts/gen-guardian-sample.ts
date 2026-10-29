// Writes docs/contoh_laporan_guardian.csv: a made up Guardian monthly report built from the demo
// data (pnpm seed:dummy), for trying the import on the Verifikasi page. Names are spelled the way
// a real report might (capitals, a "GUARDIAN" prefix, small typos) so the name matching has work
// to do, and the quantities are mostly a little below or above what the BAs claimed.
//   pnpm tsx --env-file=.env scripts/gen-guardian-sample.ts [YYYY-MM] [--messy]
// With --messy it also writes untidy variants (title lines, totals, returns, merged cells, several
// sheets, a pivot table) for trying how the importer copes; see scripts/lib/messy-report.ts.
import { writeFileSync } from 'node:fs';
import postgres from 'postgres';
import { toCsv } from '../src/server/services/exports';
import { messyCsv, messyXlsx, pivotXlsx } from './lib/messy-report';

const args = process.argv.slice(2);
const messy = args.includes('--messy');
const month = args.find((a) => !a.startsWith('--')) ?? '2026-09';
if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('give the month as YYYY-MM');
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');

/** A stable number from a text, so the file is the same every time. */
function hash(text: string): number {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}

const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  const rows = await sql<Array<{ outlet: string; product: string; units: number }>>`
    select o.name as outlet, p.name as product, sum(i.qty)::int as units
    from sale_items i
    join sales s on s.id = i.sale_id and s.voided_at is null
    join shifts f on f.id = s.shift_id
    join outlets o on o.id = f.outlet_id
    join products p on p.id = i.product_id
    where o.is_dummy and to_char(s.business_date, 'YYYY-MM') = ${month}
    group by o.name, p.name
    order by o.name, p.name`;

  const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0))
    .toISOString()
    .slice(0, 10);
  const out: string[][] = [['Nama Toko', 'Nama Produk', 'Jumlah', 'Tanggal']];
  for (const row of rows) {
    const h = hash(`${row.outlet}|${row.product}`);
    if (h % 17 === 0) continue; // sold by a BA, but not in the Guardian report at all
    // most lines match or are a little lower; some are higher than the claim
    const factor = [1, 1, 0.9, 1.1, 0.75, 1.25, 1][h % 7] as number;
    const units = Math.max(1, Math.round(row.units * factor));
    let outlet = `GUARDIAN ${row.outlet.toUpperCase()}`;
    if (h % 5 === 0) outlet = outlet.replace('CONTOH', 'CNTH'); // an abbreviation
    let product = `URIAGE ${row.product}`;
    if (h % 11 === 0) product = product.replace(/ /g, '  '); // doubled spaces
    if (h % 13 === 0) product = product.toLowerCase();
    out.push([outlet, product, String(units), lastDay]);
  }
  // purchases of products that are not in the master data (a Guardian only item)
  out.push(['GUARDIAN OUTLET CONTOH A1', 'URIAGE PRODUK LAIN TIDAK DIKENAL', '4', lastDay]);

  // the export helper writes a UTF-8 file that Excel opens, which is what a real report is too
  const [headers, ...body] = out as [string[], ...string[][]];
  writeFileSync(
    'docs/contoh_laporan_guardian.csv',
    toCsv({ name: 'contoh', headers, rows: body }),
    'utf8',
  );
  process.stdout.write(`gen-guardian-sample: ${out.length - 1} rows for ${month}\n`);

  if (messy) {
    const clean = rows.slice(0, 60).map((r) => ({
      outlet: `GUARDIAN ${r.outlet.toUpperCase()}`,
      product: r.product,
      units: r.units,
    }));
    writeFileSync('docs/contoh_laporan_guardian_berantakan.csv', messyCsv(month, clean), 'utf8');
    writeFileSync('docs/contoh_laporan_guardian_berantakan.xlsx', await messyXlsx(month, clean));
    writeFileSync('docs/contoh_laporan_guardian_pivot.xlsx', await pivotXlsx(clean));
    process.stdout.write('gen-guardian-sample: wrote the three messy variants in docs/\n');
  }
} finally {
  await sql.end({ timeout: 5 });
}
