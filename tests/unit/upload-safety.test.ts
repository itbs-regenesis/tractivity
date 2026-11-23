import { crc32, deflateRawSync } from 'node:zlib';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { neutralizeCell } from '@/domain/csv';
import { AppError } from '@/domain/errors';
import { readSheet } from '@/server/guardian/sheet';
import { assertSafeZip } from '@/server/guardian/zip-guard';
import { readBounded, safeFileName, unknownKeys } from '@/server/http/body';

/** A zip file whose directory claims `size` bytes per entry, built without inflating anything. */
function zipOf(entries: Array<{ name: string; data: Buffer; claimedSize?: number }>): Uint8Array {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const packed = deflateRawSync(entry.data);
    const name = Buffer.from(entry.name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(entry.data), 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(entry.claimedSize ?? entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    parts.push(local, name, packed);

    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(20, 4);
    dir.writeUInt16LE(20, 6);
    dir.writeUInt16LE(8, 10);
    dir.writeUInt32LE(crc32(entry.data), 16);
    dir.writeUInt32LE(packed.length, 20);
    dir.writeUInt32LE(entry.claimedSize ?? entry.data.length, 24);
    dir.writeUInt16LE(name.length, 28);
    dir.writeUInt32LE(offset, 42);
    central.push(dir, name);
    offset += local.length + name.length + packed.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, directory, end]));
}

const code = async (run: () => unknown): Promise<string> => {
  try {
    await run();
  } catch (error) {
    if (error instanceof AppError) return `${error.code}:${String(error.details.reason ?? '')}`;
    throw error;
  }
  return 'OK';
};

describe('zip bombs', () => {
  it('a small file that expands to a huge one is refused without being opened', async () => {
    // 200 MB of zeros packs into about 200 KB
    const bomb = zipOf([{ name: 'xl/worksheets/sheet1.xml', data: Buffer.alloc(200_000_000) }]);
    expect(bomb.length).toBeLessThan(1_000_000);
    expect(await code(() => assertSafeZip(bomb))).toBe(
      'FILE_UNREADABLE:xlsx_too_large_when_opened',
    );
    expect(await code(() => readSheet(bomb, 'laporan.xlsx'))).toBe(
      'FILE_UNREADABLE:xlsx_too_large_when_opened',
    );
  });

  it('many small entries are refused too', async () => {
    const many = zipOf(
      Array.from({ length: 300 }, (_, i) => ({ name: `f${i}.xml`, data: Buffer.from('x') })),
    );
    expect(await code(() => assertSafeZip(many))).toBe(
      'FILE_UNREADABLE:xlsx_too_large_when_opened',
    );
  });

  it('a truncated or garbled archive is a clean "unreadable", never a crash', async () => {
    const good = zipOf([{ name: 'a.xml', data: Buffer.from('<a/>') }]);
    for (const broken of [
      good.slice(0, good.length - 10),
      good.slice(0, 20),
      new Uint8Array([0x50, 0x4b]),
    ]) {
      const result = await code(() => readSheet(broken, 'laporan.xlsx'));
      expect(result).toMatch(/^FILE_UNREADABLE:/);
    }
  });

  it('a normal workbook still opens', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Data');
    sheet.addRow(['OUTLET', 'PRODUK', 'QTY']);
    sheet.addRow(['GUARDIAN PLAZA', 'SERUM', 4]);
    const bytes = new Uint8Array(await workbook.xlsx.writeBuffer());
    const grid = await readSheet(bytes, 'laporan.xlsx');
    expect(grid[1]).toEqual(['GUARDIAN PLAZA', 'SERUM', '4']);
  });
});

describe('a file that is not what its name says', () => {
  it('a zip renamed .csv, a binary renamed .csv and text renamed .xlsx are all refused', async () => {
    const zip = zipOf([{ name: 'a.xml', data: Buffer.from('<a/>') }]);
    expect(await code(() => readSheet(zip, 'laporan.csv'))).toBe(
      'FILE_TYPE_UNSUPPORTED:zip_renamed_csv',
    );
    expect(await code(() => readSheet(new Uint8Array([1, 2, 0, 3, 4]), 'laporan.csv'))).toBe(
      'FILE_TYPE_UNSUPPORTED:binary_not_text',
    );
    expect(
      await code(() => readSheet(new TextEncoder().encode('a,b\n1,2\n'), 'laporan.xlsx')),
    ).toBe('FILE_TYPE_UNSUPPORTED:xlsx_not_a_workbook');
  });

  it('other extensions and double extensions are refused', async () => {
    const csv = new TextEncoder().encode('a,b\n1,2\n');
    for (const name of [
      'laporan.exe',
      'laporan.csv.exe',
      'laporan',
      'laporan.html',
      'laporan.xlsm',
    ]) {
      expect(await code(() => readSheet(csv, name))).toBe('FILE_TYPE_UNSUPPORTED:');
    }
  });
});

describe('size of what is read', () => {
  it('too many cells and a cell with too much text are refused', async () => {
    const wide = `${Array.from({ length: 100 }, (_, i) => `c${i}`).join(',')}\n`;
    const manyCells = new TextEncoder().encode(wide.repeat(10_500));
    expect(await code(() => readSheet(manyCells, 'laporan.csv'))).toBe(
      'FILE_UNREADABLE:too_many_cells',
    );
    const longCell = new TextEncoder().encode(`a,b\n${'x'.repeat(1_001)},2\n`);
    expect(await code(() => readSheet(longCell, 'laporan.csv'))).toBe(
      'FILE_UNREADABLE:cell_too_long',
    );
  });
});

describe('request bodies', () => {
  const requestOf = (body: BodyInit, headers: Record<string, string> = {}) =>
    new Request('http://app.test/x', { method: 'POST', body, headers });

  it('stops reading at the limit instead of holding everything', async () => {
    expect(await readBounded(requestOf('x'.repeat(100)), 50)).toBeNull();
    const ok = await readBounded(requestOf('x'.repeat(40)), 50);
    expect(ok?.length).toBe(40);
    // a lying Content-Length does not help, and an honest big one is refused up front
    expect(await readBounded(requestOf('x'.repeat(100), { 'content-length': '1' }), 50)).toBeNull();
    expect(await readBounded(requestOf('x', { 'content-length': '999' }), 50)).toBeNull();
  });

  it('a body of many chunks is stopped part way', async () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new Uint8Array(1_000));
        if (pulled > 1_000_000) controller.close();
      },
    });
    const request = new Request('http://app.test/x', {
      method: 'POST',
      body: stream,
      // @ts-expect-error duplex is required by Node for stream bodies
      duplex: 'half',
    });
    expect(await readBounded(request, 10_000)).toBeNull();
    expect(pulled).toBeLessThan(100);
  });
});

describe('file names', () => {
  it('lose folders, control and direction characters, and leading dots', () => {
    expect(safeFileName('../../etc/passwd')).toBe('passwd');
    expect(safeFileName('C:\\Users\\x\\laporan.xlsx')).toBe('laporan.xlsx');
    expect(safeFileName('lapo\u0000ran\u202etxt.csv')).toBe('laporantxt.csv');
    expect(safeFileName('...hidden.csv')).toBe('hidden.csv');
    expect(safeFileName('')).toBe('unggahan');
    expect(safeFileName('a'.repeat(500)).length).toBe(120);
    expect(safeFileName('<script>alert(1)</script>.csv')).toBe('script.csv');
  });
});

describe('unknown fields', () => {
  it('lists fields that were sent and not kept, including nested ones', () => {
    expect(unknownKeys({ a: 1, role: 'x' }, { a: 1 })).toEqual(['role']);
    expect(
      unknownKeys({ items: [{ id: 1, price: 2 }, { id: 3 }] }, { items: [{ id: 1 }, { id: 3 }] }),
    ).toEqual(['items[0].price']);
    expect(unknownKeys({ a: 1 }, { a: 1 })).toEqual([]);
    expect(unknownKeys('text', 'text')).toEqual([]);
  });
});

describe('formula injection', () => {
  it('text that starts like a formula becomes text, numbers and plain text are untouched', () => {
    for (const bad of [
      '=1+1',
      '+1',
      '-1',
      '@SUM(A1)',
      '\tx',
      '\rx',
      '=HYPERLINK("http://x","y")',
    ]) {
      expect(neutralizeCell(bad)).toBe(`'${bad}`);
    }
    for (const fine of ['Budi', 'a=b', '1-2', '', 'Rp 5']) expect(neutralizeCell(fine)).toBe(fine);
  });
});
