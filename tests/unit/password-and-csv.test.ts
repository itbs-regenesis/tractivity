import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseCsv } from '@/domain/csv';
import { ean13CheckDigit, isValidEan13 } from '@/domain/ean13';
import { checkPassword } from '@/domain/password';
import { parseProductCsv } from '@/domain/products-csv';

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
    expect(checkPassword('UriAge1234')).toBe('common');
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
    expect(ean13CheckDigit('400638133393')).toBe(1); // 4006381333931 is a well known valid code
    expect(isValidEan13('4006381333931')).toBe(true);
    expect(isValidEan13('4006381333932')).toBe(false);
    expect(isValidEan13('400638133393')).toBe(false);
    expect(isValidEan13('40063813339a1')).toBe(false);
  });

  it('every code built with the check digit validates, and any single digit change breaks it (property)', () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^\d{12}$/),
        fc.integer({ min: 0, max: 11 }),
        fc.integer({ min: 1, max: 9 }),
        (first12, pos, bump) => {
          const code = `${first12}${ean13CheckDigit(first12)}`;
          expect(isValidEan13(code)).toBe(true);
          const changed =
            code.slice(0, pos) + String((Number(code[pos]) + bump) % 10) + code.slice(pos + 1);
          expect(isValidEan13(changed)).toBe(false);
        },
      ),
    );
  });
});

describe('parseCsv', () => {
  it('handles quotes, commas and line breaks inside quotes, CRLF and a BOM', () => {
    const text = '﻿a,b,c\r\n1,"x, y","say ""hi"""\r\n"multi\nline",2,3\r\n\r\n';
    expect(parseCsv(text)).toEqual([
      ['a', 'b', 'c'],
      ['1', 'x, y', 'say "hi"'],
      ['multi\nline', '2', '3'],
    ]);
  });

  it('keeps empty cells and a final line without a newline', () => {
    expect(parseCsv('a,,c\n,,\nx,y,z')).toEqual([
      ['a', '', 'c'],
      ['', '', ''],
      ['x', 'y', 'z'],
    ]);
  });

  it('rejects an unterminated quote', () => {
    expect(() => parseCsv('a,"b\n1,2')).toThrowError(RangeError);
  });

  it('round trips arbitrary fields written with standard quoting (property)', () => {
    const cell = fc.string({ maxLength: 12 }).filter((s) => s.trim() === s || true);
    fc.assert(
      fc.property(
        fc.array(fc.array(cell, { minLength: 2, maxLength: 4 }), { minLength: 1, maxLength: 6 }),
        (table) => {
          const rows = table.filter((r) => !(r.length === 1 && r[0] === ''));
          const csv = rows
            .map((r) => r.map((c) => `"${c.replaceAll('"', '""')}"`).join(','))
            .join('\n');
          expect(parseCsv(csv)).toEqual(rows);
        },
      ),
    );
  });
});

const HEADER = 'sku_code,name,category,variant_size,barcode,base_price,is_active,sort_order';

describe('parseProductCsv', () => {
  it('reads valid rows and applies defaults', () => {
    const { rows, issues } = parseProductCsv(
      `${HEADER}\nur-01, Gel ,Pembersih,200 ml,4006381333931,145000,ya,5\nUR-02,Krim,Pelembap,,,85000,,`,
    );
    expect(issues).toEqual([]);
    expect(rows).toEqual([
      {
        line: 2,
        skuCode: 'UR-01',
        name: 'Gel',
        category: 'Pembersih',
        variantSize: '200 ml',
        barcode: '4006381333931',
        basePrice: 145000,
        isActive: true,
        sortOrder: 5,
      },
      {
        line: 3,
        skuCode: 'UR-02',
        name: 'Krim',
        category: 'Pelembap',
        variantSize: null,
        barcode: null,
        basePrice: 85000,
        isActive: true,
        sortOrder: 20,
      },
    ]);
  });

  it('accepts the columns in any order and ignores unknown ones', () => {
    const { rows, issues } = parseProductCsv(
      'base_price,extra,name,category,sku_code\n1000,zzz,Sabun,Higiene,UR-09',
    );
    expect(issues).toEqual([]);
    expect(rows[0]).toMatchObject({ skuCode: 'UR-09', basePrice: 1000 });
  });

  it('explains every problem with line, field and code', () => {
    const csv = [
      HEADER,
      ',Tanpa kode,A,,,1000,,', // required sku
      'UR-1,,A,,,1000,,', // required name
      'UR-2,Nama,A,,,85.000,,', // price with dots is ambiguous
      'UR-3,Nama,A,,4006381333932,1000,,', // bad EAN-13 check digit
      'UR-4,Nama,A,,12ab,1000,,', // not digits
      'UR-5,Nama,A,,,1000,mungkin,', // bad boolean
      'UR-6,Nama,A,,,1000,,abc', // bad sort order
      'UR-7,Nama,A,,,-5,,', // negative
      'bad sku!,Nama,A,,,1000,,', // bad sku
    ].join('\n');
    const { rows, issues } = parseProductCsv(csv);
    expect(rows).toHaveLength(0);
    expect(issues.map((i) => `${i.line}:${i.field}:${i.code}`)).toEqual([
      '2:sku_code:required',
      '3:name:required',
      '4:base_price:bad_price',
      '5:barcode:bad_ean13',
      '6:barcode:bad_barcode',
      '7:is_active:bad_boolean',
      '8:sort_order:bad_number',
      '9:base_price:bad_price',
      '10:sku_code:bad_sku',
    ]);
  });

  it('flags duplicate SKUs and barcodes within the file', () => {
    const csv = `${HEADER}\nUR-1,A,X,,4006381333931,1000,,\nur-1,B,X,,,1000,,\nUR-3,C,X,,4006381333931,1000,,`;
    const { issues } = parseProductCsv(csv);
    expect(issues.map((i) => `${i.line}:${i.code}`)).toEqual([
      '3:duplicate_sku',
      '4:duplicate_barcode',
    ]);
  });

  it('reports missing required columns, an empty file and malformed CSV', () => {
    expect(
      parseProductCsv('sku_code,name\nUR-1,A').issues.map((i) => `${i.field}:${i.code}`),
    ).toEqual(['category:missing_column', 'base_price:missing_column']);
    expect(parseProductCsv('').issues[0]?.code).toBe('empty_file');
    expect(parseProductCsv('a,"b').issues[0]?.code).toBe('csv_malformed');
  });

  it('limits the number of rows', () => {
    const many = Array.from({ length: 2001 }, (_, i) => `UR-${i},N,C,,,1000,,`).join('\n');
    expect(parseProductCsv(`${HEADER}\n${many}`).issues[0]?.code).toBe('too_many_rows');
  });
});
