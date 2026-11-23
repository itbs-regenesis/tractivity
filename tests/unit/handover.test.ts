import { describe, expect, it } from 'vitest';
import { credentialsCsv, handoverText, safeCell } from '@/lib/handover';

describe('handover text', () => {
  const base = {
    fullName: 'Siti Aminah',
    username: 'siti.aminah',
    temporaryPassword: 'Kopi-Hangat-4821',
    origin: 'https://tracker.example.com/',
  };

  it('tells a DA the address, name and password, in the informal form', () => {
    const text = handoverText({ ...base, role: 'BA' });
    expect(text).toContain('Halo Siti Aminah,');
    expect(text).toContain('Alamat: https://tracker.example.com/login');
    expect(text).toContain('Nama pengguna: siti.aminah');
    expect(text).toContain('Kata sandi sementara: Kopi-Hangat-4821');
    expect(text).toContain('kamu');
    expect(text).not.toContain('autentikator');
  });

  it('has no two factor step for anyone, and speaks neutrally to staff', () => {
    for (const role of ['MANAGER', 'SPV'] as const) {
      const text = handoverText({ ...base, role });
      expect(text).not.toContain('autentikator');
      expect(text).not.toContain('kamu');
    }
  });

  it('never has an em dash', () => {
    expect(handoverText({ ...base, role: 'SPV' })).not.toContain(String.fromCharCode(0x2014));
  });
});

describe('credentials CSV', () => {
  it('starts with a BOM, quotes every cell and ends each line with CRLF', () => {
    const csv = credentialsCsv([{ username: 'a.b', temporaryPassword: 'x,y"z' }]);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv).toContain('"Nama pengguna","Kata sandi sementara"\r\n');
    expect(csv).toContain('"a.b","x,y""z"\r\n');
  });

  it('turns anything a spreadsheet would run as a formula into text', () => {
    for (const bad of ['=1+1', '+1', '-1', '@SUM(A1)', '\tx', '\rx']) {
      expect(safeCell(bad)).toBe(`'${bad}`);
    }
    expect(safeCell('Kopi-Hangat-4821')).toBe('Kopi-Hangat-4821');
    const csv = credentialsCsv([{ username: 'ok', temporaryPassword: '=cmd|calc' }]);
    expect(csv).toContain('"\'=cmd|calc"');
  });
});
