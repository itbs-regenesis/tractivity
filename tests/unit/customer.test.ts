import { describe, expect, it } from 'vitest';
import { judgeCustomer, maskPhone, normalizeCustomerName, normalizePhone } from '@/domain/customer';

describe('normalizePhone', () => {
  it.each([
    ['081234567890', '+6281234567890'],
    ['0812-3456-7890', '+6281234567890'],
    ['+62 812 3456 7890', '+6281234567890'],
    ['6281234567890', '+6281234567890'],
    ['81234567890', '+6281234567890'],
    ['(0812) 3456 7890', '+6281234567890'],
    ['+65 9123 4567', '+6591234567'],
  ])('%s becomes %s', (raw, expected) => {
    expect(normalizePhone(raw)).toBe(expected);
  });

  it.each([
    '',
    'abc',
    '0812',
    '12345',
    '08123456789012345',
    '+0812345678',
    '0812 3456 78x0',
    '++6281234567890',
    '08123456789; drop table sales',
  ])('%j is not a phone number', (raw) => {
    expect(normalizePhone(raw)).toBeNull();
  });
});

describe('normalizeCustomerName', () => {
  it('trims, squeezes spaces and drops control and zero width characters', () => {
    expect(normalizeCustomerName('  Ibu   Sari​\n')).toBe('Ibu Sari');
    expect(normalizeCustomerName('Budi\u0000')).toBe('Budi');
  });
});

describe('judgeCustomer', () => {
  it('accepts a skip with nothing else', () => {
    expect(judgeCustomer({ declined: true })).toEqual({ ok: true, record: { declined: true } });
  });

  it('cleans a name and a phone number', () => {
    expect(judgeCustomer({ name: '  Ibu  Sari ', phone: '0812 3456 7890' })).toEqual({
      ok: true,
      record: { declined: false, name: 'Ibu Sari', phone: '+6281234567890' },
    });
  });

  it('names the first problem', () => {
    expect(judgeCustomer({ name: 'A', phone: '081234567890' })).toEqual({
      ok: false,
      problem: { field: 'name', message: 'too_short' },
    });
    expect(judgeCustomer({ name: 'Ibu Sari', phone: '123' })).toEqual({
      ok: false,
      problem: { field: 'phone', message: 'invalid_phone' },
    });
    expect(judgeCustomer({ name: 'x'.repeat(81), phone: '081234567890' })).toEqual({
      ok: false,
      problem: { field: 'name', message: 'too_long' },
    });
  });
});

describe('maskPhone', () => {
  it('keeps the country code and the last four digits', () => {
    expect(maskPhone('+6281234567890')).toBe('+62•••••••7890');
  });
});
