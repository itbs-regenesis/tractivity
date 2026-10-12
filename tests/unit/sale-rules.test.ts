import { describe, expect, it } from 'vitest';
import {
  baCanVoid,
  OCCURRED_AT_MAX_AGE_MS,
  occurredAtAllowedForSales,
} from '../../src/domain/sale-rules';
import { newClientUuid } from '../../src/lib/client-uuid';
import { explain } from '../../src/lib/i18n/promo';

const NOW = new Date('2026-10-12T05:00:00Z'); // 12:00 Jakarta

describe('occurredAtAllowedForSales', () => {
  it('accepts [now - 48h, now] and nothing outside it', () => {
    expect(occurredAtAllowedForSales(NOW, NOW)).toBe(true);
    expect(occurredAtAllowedForSales(new Date(NOW.getTime() - OCCURRED_AT_MAX_AGE_MS), NOW)).toBe(
      true,
    );
    expect(
      occurredAtAllowedForSales(new Date(NOW.getTime() - OCCURRED_AT_MAX_AGE_MS - 1), NOW),
    ).toBe(false);
    expect(occurredAtAllowedForSales(new Date(NOW.getTime() + 1), NOW)).toBe(false);
  });
});

describe('baCanVoid', () => {
  const order = (createdAt: string) => ({
    createdAt: new Date(createdAt),
    businessDate: '2026-10-12',
  });

  it('allows the window and refuses just after it', () => {
    const created = '2026-10-12T04:30:00Z';
    expect(baCanVoid(order(created), new Date('2026-10-12T05:00:00Z'), 30)).toBe(true); // exactly 30 min
    expect(baCanVoid(order(created), new Date('2026-10-12T05:00:00.001Z'), 30)).toBe(false);
  });

  it('refuses across a Jakarta midnight even inside the window', () => {
    // created 23:50 Jakarta, now 00:10 Jakarta the next day: 20 minutes, but another business day
    expect(baCanVoid(order('2026-10-12T16:50:00Z'), new Date('2026-10-12T17:10:00Z'), 30)).toBe(
      false,
    );
    // the same 20 minutes inside one day is fine
    expect(baCanVoid(order('2026-10-12T16:30:00Z'), new Date('2026-10-12T16:50:00Z'), 30)).toBe(
      true,
    );
  });

  it('refuses a clock that runs backwards', () => {
    expect(baCanVoid(order('2026-10-12T05:00:00Z'), new Date('2026-10-12T04:59:00Z'), 30)).toBe(
      false,
    );
  });
});

describe('explain', () => {
  it('writes the cart explanation in Indonesian with whole rupiah', () => {
    expect(
      explain({
        kind: 'line',
        promotionId: 'p',
        name: 'Diskon Serum 10%',
        amount: 34_500,
        productName: 'Serum',
        units: 1,
      }),
    ).toBe('Diskon Serum 10%: hemat Rp 34.500 untuk Serum');
    expect(
      explain({
        kind: 'line',
        promotionId: 'p',
        name: 'Beli 2 Gratis 1',
        amount: 90_000,
        productName: 'Tabir Surya',
        units: 1,
      }),
    ).toContain('Rp 90.000');
    expect(explain({ kind: 'basket', promotionId: 'p', name: 'Hemat', amount: 50_000 })).toBe(
      'Hemat: hemat Rp 50.000 dari total belanja',
    );
    expect(
      explain({ kind: 'gift', promotionId: 'p', name: 'Hadiah', qty: 1, productName: 'Pouch' }),
    ).toBe('Hadiah: gratis 1 Pouch');
    expect(
      explain({ kind: 'gift_skipped', promotionId: 'p', name: 'Hadiah', productName: 'Pouch' }),
    ).toContain('habis');
  });
});

describe('newClientUuid', () => {
  it('makes distinct v4 UUIDs', () => {
    const a = newClientUuid();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newClientUuid()).not.toBe(a);
  });
});
