import { describe, expect, it } from 'vitest';
import { COMPETITOR_TAGS, competitorTagText, isCompetitorTag } from '@/domain/competitor';
import { movementEffect } from '@/domain/stock-movement';

describe('movementEffect', () => {
  const delivery = { kind: 'DELIVERY', fromOutletId: null, toOutletId: 'a', qty: 10 } as const;
  const transfer = { kind: 'TRANSFER', fromOutletId: 'b', toOutletId: 'a', qty: 4 } as const;

  it('adds a delivery to the receiving store and touches no other store', () => {
    expect(movementEffect(delivery, 'a')).toBe(10);
    expect(movementEffect(delivery, 'b')).toBe(0);
  });

  it('adds a transfer to the receiver and takes it from the sender', () => {
    expect(movementEffect(transfer, 'a')).toBe(4);
    expect(movementEffect(transfer, 'b')).toBe(-4);
    expect(movementEffect(transfer, 'c')).toBe(0);
  });
});

describe('competitor tags', () => {
  it('knows every brand and type pair and nothing else', () => {
    expect(COMPETITOR_TAGS).toHaveLength(30);
    expect(isCompetitorTag('LRP:PROMO')).toBe(true);
    expect(isCompetitorTag('LRP:HACK')).toBe(false);
    expect(isCompetitorTag("'; drop table x; --")).toBe(false);
  });

  it('reads as words', () => {
    expect(competitorTagText('BIODERMA:DISKON')).toBe('BIODERMA, Diskon');
  });
});
