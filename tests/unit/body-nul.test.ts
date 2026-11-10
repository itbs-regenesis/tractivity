import { describe, expect, it } from 'vitest';
import { containsNul } from '@/server/http/body';

const NUL = String.fromCharCode(0);

describe('containsNul', () => {
  it('finds a NUL in a string, a key, an array item or a nested value', () => {
    expect(containsNul(`a${NUL}b`)).toBe(true);
    expect(containsNul({ [`k${NUL}`]: 1 })).toBe(true);
    expect(containsNul(['ok', { deep: [`x${NUL}`] }])).toBe(true);
  });

  it('lets everything else through', () => {
    expect(containsNul('Ibu Sari, 0812 3456 7890')).toBe(false);
    expect(containsNul({ a: 1, b: [true, null, 'ok'], c: { d: '' } })).toBe(false);
    expect(containsNul(null)).toBe(false);
    expect(containsNul(42)).toBe(false);
  });
});
