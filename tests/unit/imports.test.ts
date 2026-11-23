import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { detectDelimiter, parseCsv } from '@/domain/csv';
import { ean13CheckDigit, isValidEan13 } from '@/domain/ean13';
import { parseBaCsv, parseOutletCsv, parseProductCsv, parseRegionCsv } from '@/domain/imports';
import { checkPassword } from '@/domain/password';
import { toCsv } from '@/server/services/exports';

describe('password policy', () => {
  it('requires at least 10 characters', () => {
    expect(checkPassword('Short1!')).toBe('too_short');
    expect(checkPassword('123456789')).toBe('too_short');
    expect(checkPassword('Kopi-Susu-26')).toBeNull();
  });

  it('rejects very long input, common passwords and passwords built from the username', () => {
    expect(checkPassword('a'.repeat(129))).toBe('too_long');
    expect(checkPassword('Password123')).toBe('common');
    expect(checkPassword('1234567890')).toBe('common');
    expect(checkPassword('xx-ba01-yy-zz', 'ba01')).toBe('contains_username');
    expect(checkPassword('xx-ba01-yy-zz')).toBeNull();
  });

  it('rejects repetitive passwords', () => {
    expect(checkPassword('aaaaaaaaaaaa')).toBe('repetitive');
    expect(checkPassword('abababababab')).toBe('repetitive');
  });
});

describe('EAN-13', () => {
  it('computes the GS1 check digit', () => {
    expect(ean13CheckDigit('400638133393')).toBe(1);
    expect(isValidEan13('4006381333931')).toBe(true);
    expect(isValidEan13('4006381333932')).toBe(false);
    expect(isValidEan13('400638133393')).toBe(false);
  });

  it('every code built with the check digit validates (property)', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^\d{12}$/), (first12) => {
        expect(isValidEan13(`${first12}${ean13CheckDigit(first12)}`)).toBe(true);
      }),
    );
  });
});

describe('parseCsv', () => {
  it('handles quotes, delimiters and line breaks inside quotes, CRLF and a BOM', () => {
    const text = '﻿a,b,c\r\n1,"x, y","say ""hi"""\r\n"multi\nline",2,3\r\n\r\n';
    expect(parseCsv(text)).toEqual([
      ['a', 'b', 'c'],
      ['1', 'x, y', 'say "hi"'],
      ['multi\nline', '2', '3'],
    ]);
  });

  it('reads semicolon and tab separated files, as Indonesian spreadsheets export them', () => {
    expect(parseCsv('a;b;c\n1;2;3', ';')).toEqual([
      ['a', 'b', 'c'],
      ['1', '2', '3'],
    ]);
    expect(parseCsv('a\tb\n1\t2', '\t')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(detectDelimiter('Outlet;Produk;Qty\nGI;Serum;5')).toBe(';');
    expect(detectDelimiter('Outlet,Produk,Qty')).toBe(',');
    expect(detectDelimiter('Outlet\tProduk\tQty')).toBe('\t');
    expect(detectDelimiter('"a;b",c,d')).toBe(',');
  });

  it('keeps empty cells and rejects an unterminated quote', () => {
    expect(parseCsv('a,,c\nx,y,z')).toEqual([
      ['a', '', 'c'],
      ['x', 'y', 'z'],
    ]);
    expect(() => parseCsv('a,"b\n1,2')).toThrowError(RangeError);
  });

  it('round trips arbitrary fields written with standard quoting (property)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.array(fc.string({ maxLength: 12 }), { minLength: 2, maxLength: 4 }), {
          minLength: 1,
          maxLength: 6,
        }),
        (table) => {
          const csv = table
            .map((r) => r.map((c) => `"${c.replaceAll('"', '""')}"`).join(','))
            .join('\n');
          expect(parseCsv(csv)).toEqual(table);
        },
      ),
    );
  });
});

describe('the shipped product seed', () => {
  const { rows, issues } = parseProductCsv(readFileSync('data/uriage_products_seed.csv', 'utf8'));

  it('has no problems and exactly 31 products', () => {
    expect(issues).toEqual([]);
    expect(rows).toHaveLength(31);
  });

  it('covers 12 ranges and both channels, with reference prices', () => {
    expect(new Set(rows.map((r) => r.range)).size).toBe(12);
    expect(new Set(rows.map((r) => r.channel))).toEqual(new Set(['RETAIL', 'MEDICAL & RETAIL']));
    expect(rows.every((r) => r.rrpIdr !== null && r.rrpIdr > 0)).toBe(true);
  });
});

describe('parseProductCsv', () => {
  const H = 'range,name,channel,rrp_idr';
  it('reads valid rows and applies defaults', () => {
    const { rows, issues } = parseProductCsv(
      `${H}\nbariesun,Aqua Fluid,retail,240000\nHYSEAC,Serum B,Medical & Retail,`,
    );
    expect(issues).toEqual([]);
    expect(rows[0]).toMatchObject({
      range: 'BARIESUN',
      // the old header `name` means the Guardian name (D149); no own name in the file
      guardianName: 'Aqua Fluid',
      name: null,
      channel: 'RETAIL',
      rrpIdr: 240000,
      isActive: null,
      serialUnique: null,
    });
    expect(rows[1]).toMatchObject({ channel: 'MEDICAL & RETAIL', rrpIdr: null });
  });

  it('accepts the columns in any order and a semicolon delimiter', () => {
    const { rows, issues } = parseProductCsv('name;channel;range;rrp_idr\nSerum;RETAIL;AGE;985000');
    expect(issues).toEqual([]);
    expect(rows[0]).toMatchObject({ guardianName: 'Serum', range: 'AGE' });
  });

  it('explains every problem with line, field and code', () => {
    const csv = [
      `${H},barcode_ean,is_active`,
      ',Tanpa range,RETAIL,1,,',
      'AGE,,RETAIL,1,,',
      'AGE,Nama,TOKO,1,,',
      'AGE,Nama2,RETAIL,85.000,,',
      'AGE,Nama3,RETAIL,1,4006381333932,',
      'AGE,Nama4,RETAIL,1,,mungkin',
    ].join('\n');
    const { rows, issues } = parseProductCsv(csv);
    expect(rows).toHaveLength(0);
    expect(issues.map((i) => `${i.line}:${i.field}:${i.code}`)).toEqual([
      '2:range:required',
      '3:nama_guardian:required',
      '4:channel:bad_channel',
      '5:rrp_idr:bad_number',
      '6:barcode_ean:bad_ean13',
      '7:is_active:bad_boolean',
    ]);
  });

  it('reads our own name and the Guardian name from separate columns (D149)', () => {
    const { rows, issues } = parseProductCsv(
      'range,nama,nama_guardian,channel\nAGE,Serum 30ml,AGE ABSOLU SERUM B,RETAIL',
    );
    expect(issues).toEqual([]);
    expect(rows[0]).toMatchObject({ name: 'Serum 30ml', guardianName: 'AGE ABSOLU SERUM B' });
  });

  it('flags duplicate names and barcodes inside the file', () => {
    const csv = `${H},barcode_ean\nAGE,Serum,RETAIL,1,4006381333931\nAGE,SERUM,RETAIL,1,\nAGE,Krim,RETAIL,1,4006381333931`;
    expect(parseProductCsv(csv).issues.map((i) => `${i.line}:${i.code}`)).toEqual([
      '3:duplicate_name',
      '4:duplicate_barcode',
    ]);
  });

  it('reports missing columns, an empty file and malformed CSV', () => {
    expect(parseProductCsv('range,name\nA,B').issues.map((i) => `${i.field}:${i.code}`)).toEqual([
      'channel:missing_column',
    ]);
    expect(parseProductCsv('').issues[0]?.code).toBe('empty_file');
    expect(parseProductCsv('a,"b').issues[0]?.code).toBe('csv_malformed');
  });

  it('limits the number of rows', () => {
    const many = Array.from({ length: 2001 }, (_, i) => `A,N${i},RETAIL,1`).join('\n');
    expect(parseProductCsv(`${H}\n${many}`).issues[0]?.code).toBe('too_many_rows');
  });
});

describe('parseRegionCsv and parseOutletCsv', () => {
  it('reads regions and rejects duplicates', () => {
    expect(parseRegionCsv('name\nJabodetabek\nBandung').rows.map((r) => r.name)).toEqual([
      'Jabodetabek',
      'Bandung',
    ]);
    expect(parseRegionCsv('name\nBandung\nbandung').issues).toEqual([
      { line: 3, field: 'name', code: 'duplicate_name' },
    ]);
    expect(parseRegionCsv('nama\nX').issues[0]).toEqual({
      line: 1,
      field: 'name',
      code: 'missing_column',
    });
  });

  it('reads outlets with optional hours and validates them', () => {
    const csv =
      'region,name,city,opens_at,closes_at\nJabodetabek,Outlet A,Jakarta,10:00,22:00\nJabodetabek,Outlet B,Depok,,';
    const { rows, issues } = parseOutletCsv(csv);
    expect(issues).toEqual([]);
    expect(rows[0]).toMatchObject({ opensAt: '10:00', closesAt: '22:00', isActive: true });
    expect(rows[1]).toMatchObject({ opensAt: null, closesAt: null });
    const bad = parseOutletCsv('region,name,city,opens_at\nR,O,C,25:00');
    expect(bad.issues).toEqual([{ line: 2, field: 'opens_at', code: 'bad_clock' }]);
  });
});

describe('parseBaCsv', () => {
  it('reads DA accounts and normalizes usernames and emails', () => {
    const { rows, issues } = parseBaCsv(
      'username,full_name,region,email,phone\nSiti.A,Siti Aminah,Jabodetabek,SITI@Mail.id,0812',
    );
    expect(issues).toEqual([]);
    expect(rows[0]).toMatchObject({
      username: 'siti.a',
      email: 'siti@mail.id',
      phone: '0812',
      region: 'Jabodetabek',
    });
  });

  it('flags bad and repeated usernames and emails', () => {
    const csv = [
      'username,full_name,region,email',
      'ab,Terlalu pendek,R,',
      'siti,Siti,R,bukan-email',
      'budi,Budi,R,b@x.id',
      'Budi,Budi dua,R,',
      'andi,Andi,R,b@x.id',
    ].join('\n');
    expect(parseBaCsv(csv).issues.map((i) => `${i.line}:${i.field}:${i.code}`)).toEqual([
      '2:username:bad_username',
      '3:email:bad_email',
      '5:username:duplicate_username',
      '6:email:duplicate_email',
    ]);
  });
});

describe('toCsv', () => {
  it('starts with a BOM so Excel reads UTF-8, quotes what needs it, and ends lines with CRLF', () => {
    const text = toCsv({
      name: 'x',
      headers: ['A', 'B'],
      rows: [
        ['satu, dua', 'say "hi"'],
        [1, null],
      ],
    });
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(text.slice(1)).toBe('A,B\r\n"satu, dua","say ""hi"""\r\n1,\r\n');
  });
});
