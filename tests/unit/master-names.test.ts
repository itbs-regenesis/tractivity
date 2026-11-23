import { describe, expect, it } from 'vitest';
import {
  lacksRegenesisName,
  nameKey,
  nameTemplateCsv,
  planNames,
  readNameFile,
} from '../../src/domain/master-names';

const entities = [
  { id: 'o1', name: 'GUARD MALL CENTRAL PARK', guardianName: 'GUARD MALL CENTRAL PARK' },
  { id: 'o2', name: 'Paskal bandung', guardianName: 'GUARD 23 PASKAL SHOPPING CENTE' },
  { id: 'o3', name: 'GUARD GRAND INDONESIA', guardianName: 'GUARD GRAND INDONESIA' },
];

describe('nameKey', () => {
  it('ignores case, accents and blanks', () => {
    expect(nameKey('  Café   Mall ')).toBe('cafe mall');
    expect(nameKey('GUARD MALL')).toBe('guard mall');
  });
});

describe('lacksRegenesisName', () => {
  it('is true while the name still is the Guardian name', () => {
    expect(lacksRegenesisName(entities[0] as (typeof entities)[number])).toBe(true);
    expect(lacksRegenesisName(entities[1] as (typeof entities)[number])).toBe(false);
  });
});

describe('readNameFile', () => {
  it('reads the prepared file format with a byte order mark', () => {
    const text =
      '﻿guardian_name,kota,regenesis_name,sumber\nGUARD MALL CENTRAL PARK,JAKARTA,Central Park,x\n';
    const read = readNameFile(text);
    expect(read.fileIssues).toEqual([]);
    expect(read.rows).toEqual([
      { line: 2, guardianName: 'GUARD MALL CENTRAL PARK', regenesisName: 'Central Park' },
    ]);
  });

  it('accepts semicolons and the Indonesian header', () => {
    const read = readNameFile('nama_guardian;nama_regenesis\nA;B\n');
    expect(read.rows).toHaveLength(1);
  });

  it('reports a missing column', () => {
    expect(readNameFile('foo,bar\n1,2\n').fileIssues).toHaveLength(2);
  });

  it('skips fully empty lines', () => {
    const read = readNameFile('guardian_name,regenesis_name\n,\nA,B\n');
    expect(read.rows.map((r) => r.guardianName)).toEqual(['A']);
  });
});

describe('planNames', () => {
  it('sets a name and matches the Guardian name loosely', () => {
    const plan = planNames(
      [{ line: 2, guardianName: 'guard  mall central park', regenesisName: 'Central Park' }],
      entities,
    );
    expect(plan.ok).toBe(true);
    expect(plan.sets).toEqual([
      {
        id: 'o1',
        guardianName: 'GUARD MALL CENTRAL PARK',
        from: 'GUARD MALL CENTRAL PARK',
        to: 'Central Park',
        line: 2,
      },
    ]);
    expect(plan.stillMissing.map((e) => e.id)).toEqual(['o3']);
  });

  it('is idempotent: a name that is already set is unchanged', () => {
    const plan = planNames(
      [
        {
          line: 2,
          guardianName: 'GUARD 23 PASKAL SHOPPING CENTE',
          regenesisName: 'Paskal bandung',
        },
      ],
      entities,
    );
    expect(plan.sets).toHaveLength(0);
    expect(plan.unchanged).toBe(1);
  });

  it('leaves a blank Regenesis name alone and reports the item as still missing', () => {
    const plan = planNames(
      [{ line: 2, guardianName: 'GUARD GRAND INDONESIA', regenesisName: '' }],
      entities,
    );
    expect(plan.blank).toBe(1);
    expect(plan.stillMissing.map((e) => e.id)).toContain('o3');
  });

  it('reports unknown Guardian names', () => {
    const plan = planNames(
      [{ line: 7, guardianName: 'GUARD NOWHERE', regenesisName: 'X' }],
      entities,
    );
    expect(plan.unknownGuardian).toEqual([{ line: 7, guardianName: 'GUARD NOWHERE' }]);
    expect(plan.ok).toBe(true);
  });

  it('refuses a Guardian name that appears twice in the file', () => {
    const plan = planNames(
      [
        { line: 2, guardianName: 'GUARD GRAND INDONESIA', regenesisName: 'Grand Indonesia' },
        { line: 3, guardianName: 'guard grand indonesia', regenesisName: 'GI' },
      ],
      entities,
    );
    expect(plan.ok).toBe(false);
    expect(plan.duplicates[0]?.line).toBe(3);
  });

  it('refuses two items that would share one Regenesis name', () => {
    const plan = planNames(
      [
        { line: 2, guardianName: 'GUARD GRAND INDONESIA', regenesisName: 'Central Park' },
        { line: 3, guardianName: 'GUARD MALL CENTRAL PARK', regenesisName: 'central park' },
      ],
      entities,
    );
    expect(plan.ok).toBe(false);
    expect(plan.duplicates.length).toBeGreaterThan(0);
  });

  it('refuses a name another item already carries', () => {
    const plan = planNames(
      [{ line: 2, guardianName: 'GUARD GRAND INDONESIA', regenesisName: 'Paskal Bandung' }],
      entities,
    );
    expect(plan.ok).toBe(false);
  });
});

describe('nameTemplateCsv', () => {
  it('writes every item and marks the ones to fill', () => {
    const csv = nameTemplateCsv('OUTLET', [
      { ...(entities[1] as (typeof entities)[number]), extra: 'BANDUNG' },
      { ...(entities[0] as (typeof entities)[number]), extra: 'JAKARTA' },
    ]);
    const read = readNameFile(csv);
    expect(read.rows.map((r) => [r.guardianName, r.regenesisName])).toEqual([
      ['GUARD 23 PASKAL SHOPPING CENTE', 'Paskal bandung'],
      ['GUARD MALL CENTRAL PARK', ''],
    ]);
    expect(csv).toContain('ISI MANUAL');
    expect(csv.startsWith('﻿guardian_name,kota,')).toBe(true);
  });
});
