import { describe, expect, it } from 'vitest';
import {
  isReservedUsername,
  isValidUsername,
  normalizeUsername,
  USERNAME_MAX,
} from '../../src/domain/username';

describe('usernames (R3.3)', () => {
  it('keeps the first name dot last name scheme valid', () => {
    for (const name of ['bobi.sakadewo', 'syafika.yahya', 'desi', 'nino', 'sekti', 'superadmin']) {
      expect(isValidUsername(name), name).toBe(true);
    }
    expect(isValidUsername('e2e-mgr-login-desktop')).toBe(true);
    expect(isValidUsername('t0a1b2c3d4')).toBe(true);
  });

  it('accepts an email address, so the later change needs no code change', () => {
    for (const email of [
      'andiar.agastya@regenesis.co.id',
      'Ari.Sulistianti@Regenesis.CO.ID',
      'dominico+uriage@regenesis.co.id',
      'a_b-c.d@sub.domain.example.com',
    ]) {
      expect(isValidUsername(email), email).toBe(true);
    }
  });

  it('refuses what is not a name or an email', () => {
    for (const bad of [
      '',
      'ab',
      ' ',
      'two words',
      'a@b',
      'a@@b.com',
      'a@b@c.com',
      '@regenesis.co.id',
      'x@.com',
      '.hidden',
      '-dash',
      'semi;colon',
      'quote"s',
      'slash/name',
      'unicode\u00e9name',
    ]) {
      expect(isValidUsername(bad), bad).toBe(false);
    }
    expect(isValidUsername('a'.repeat(USERNAME_MAX + 1))).toBe(false);
    expect(isValidUsername('a'.repeat(USERNAME_MAX))).toBe(true);
  });

  it('stores the lower case form without surrounding blanks', () => {
    expect(normalizeUsername('  Bobi.Sakadewo ')).toBe('bobi.sakadewo');
    expect(isValidUsername('  Bobi.Sakadewo ')).toBe(true);
  });

  it('knows the reserved names', () => {
    expect(isReservedUsername('Admin')).toBe(true);
    expect(isReservedUsername('bobi.sakadewo')).toBe(false);
  });
});
