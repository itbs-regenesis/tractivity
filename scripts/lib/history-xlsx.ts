// Reads the Google Form exports of the history import and renders the plan report. Shared by
// scripts/history-preview.ts (no database) and scripts/import-history.ts.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import type { HistoryCell, HistoryGrid, NameMap } from '../../src/domain/history/common';
import { readNameMap } from '../../src/domain/history/common';
import type { DaPlan } from '../../src/domain/history/da';
import type { SpvPlan } from '../../src/domain/history/spv';

function cellValue(value: ExcelJS.CellValue): HistoryCell {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'number' || typeof value === 'string') return value;
  if (typeof value === 'object') {
    if ('result' in value) return cellValue(value.result as ExcelJS.CellValue);
    if ('text' in value) return String(value.text);
  }
  return String(value);
}

export async function readSheet(file: string, sheetName: string): Promise<HistoryGrid> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(file);
  const sheet = workbook.getWorksheet(sheetName);
  if (!sheet) throw new Error(`${file}: no sheet named ${sheetName}`);
  const grid: HistoryGrid = [];
  sheet.eachRow({ includeEmpty: true }, (row, number) => {
    const cells: HistoryCell[] = [];
    for (let c = 1; c <= sheet.columnCount; c++) cells.push(cellValue(row.getCell(c).value));
    grid[number - 1] = cells;
  });
  for (let i = 0; i < grid.length; i++) grid[i] ??= [];
  return grid;
}

export function readMaps(dir: string): { outlets: NameMap; bas: NameMap; products: NameMap } {
  const read = (name: string) => readNameMap(readFileSync(join(dir, name), 'utf8'));
  return {
    outlets: read('peta_outlet.csv'),
    bas: read('peta_ba.csv'),
    products: read('peta_produk.csv'),
  };
}

export function parseRowList(text: string | undefined): Set<number> {
  return new Set(
    (text ?? '')
      .split(',')
      .map((n) => Number(n.trim()))
      .filter((n) => Number.isInteger(n) && n > 0),
  );
}

/** Markdown lines (Indonesian) that describe what the plan holds, row by row. */
export function renderPlans(da: DaPlan, spv: SpvPlan): string[] {
  const lines: string[] = [];
  const say = (line = '') => lines.push(line);
  const by = (kind: string) => da.outcomes.filter((o) => o.outcome === kind).length;
  const units = da.shifts.reduce((n, s) => n + s.sold.reduce((m, i) => m + i.qty, 0), 0);

  say('## Dermo Advisor');
  say();
  say(`Baris sumber kosong: ${da.emptyRows}`);
  say(
    `Hari kerja: ${da.shifts.length} (total ${units} unit terjual), hari libur: ${da.offDays.length}`,
  );
  say(
    `Hasil per baris: DIIMPOR ${by('DIIMPOR')}, LIBUR ${by('LIBUR')}, DIGANTIKAN ${by('DIGANTIKAN')}, KONFLIK ${by('KONFLIK')}, DILEWATI ${by('DILEWATI')}`,
  );
  say();
  say('| Baris | DA | Tanggal | Toko | Hasil | Unit | Stok tutup | Traffic | Catatan |');
  say('|---|---|---|---|---|---|---|---|---|');
  for (const o of da.outcomes) {
    const shift = da.shifts.find((s) => s.sourceRow === o.sourceRow);
    const unitsRow = shift ? shift.sold.reduce((n, i) => n + i.qty, 0) : '';
    const note = [o.reason, ...o.flags].filter(Boolean).join('; ');
    say(
      `| ${o.sourceRow} | ${o.baUsername ?? o.daName} | ${o.businessDate ?? ''} | ${o.outletName ?? ''} | ${o.outcome} | ${unitsRow} | ${shift ? shift.closing.length : ''} | ${shift ? (shift.traffic ? 'ya' : 'tidak') : ''} | ${note} |`,
    );
  }
  if (da.unmappedProducts.length > 0) {
    say();
    say('Produk di form yang tidak diimpor:');
    for (const p of da.unmappedProducts) {
      say(`- ${p.name}: ${p.rowsWithValue} baris berisi nilai (${p.reason})`);
    }
  }

  say();
  say('## Kunjungan SPV');
  say();
  const withStock = spv.visits.filter((v) => v.stock.length > 0).length;
  say(
    `Kunjungan: ${spv.visits.length} (Scorecard ${spv.visits.length}, Cek stok toko ${withStock}), dilewati: ${spv.outcomes.filter((o) => o.outcome === 'DILEWATI').length}, baris kosong: ${spv.emptyRows}`,
  );
  say();
  say('| Baris | Waktu (UTC) | Toko | Hasil | Produk dihitung | Tier | Catatan |');
  say('|---|---|---|---|---|---|---|');
  for (const o of spv.outcomes) {
    const v = spv.visits.find((x) => x.sourceRow === o.sourceRow);
    say(
      `| ${o.sourceRow} | ${v ? v.capturedAt.toISOString().slice(0, 16) : ''} | ${o.outletName ?? o.store} | ${o.outcome} | ${v ? v.stock.length : ''} | ${v?.tier ?? ''} | ${[o.reason, ...o.flags].filter(Boolean).join('; ')} |`,
    );
  }
  return lines;
}
