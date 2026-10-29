import { describe, expect, it } from 'vitest';
import { clientIp } from '@/server/security/client-ip';

const h = (init: Record<string, string>) => new Headers(init);

describe('client address behind each front door', () => {
  describe('cloudflare', () => {
    it('reads CF-Connecting-IP only', () => {
      expect(clientIp(h({ 'cf-connecting-ip': '203.0.113.7' }), 'cloudflare')).toBe('203.0.113.7');
    });

    it('ignores X-Forwarded-For and X-Real-IP, which a client can write', () => {
      expect(clientIp(h({ 'x-forwarded-for': '6.6.6.6' }), 'cloudflare')).toBeNull();
      expect(clientIp(h({ 'x-real-ip': '6.6.6.6' }), 'cloudflare')).toBeNull();
      expect(
        clientIp(
          h({ 'x-forwarded-for': '6.6.6.6', 'cf-connecting-ip': '203.0.113.7' }),
          'cloudflare',
        ),
      ).toBe('203.0.113.7');
    });
  });

  describe('caddy', () => {
    it('reads the last X-Forwarded-For entry, never the first', () => {
      expect(clientIp(h({ 'x-forwarded-for': '6.6.6.6, 10.0.0.9' }), 'caddy')).toBe('10.0.0.9');
      expect(clientIp(h({ 'x-forwarded-for': '10.0.0.9' }), 'caddy')).toBe('10.0.0.9');
      expect(clientIp(h({ 'x-forwarded-for': '1.1.1.1, 2.2.2.2, 3.3.3.3' }), 'caddy')).toBe(
        '3.3.3.3',
      );
    });

    it('ignores the Cloudflare header and X-Real-IP', () => {
      expect(clientIp(h({ 'cf-connecting-ip': '6.6.6.6' }), 'caddy')).toBeNull();
      expect(clientIp(h({ 'x-real-ip': '6.6.6.6' }), 'caddy')).toBeNull();
    });
  });

  describe('none', () => {
    it('trusts nothing', () => {
      const all = h({
        'cf-connecting-ip': '6.6.6.6',
        'x-forwarded-for': '6.6.6.6',
        'x-real-ip': '6.6.6.6',
      });
      expect(clientIp(all, 'none')).toBeNull();
    });
  });

  it('accepts IPv6 and refuses anything that is not an address', () => {
    expect(clientIp(h({ 'cf-connecting-ip': '2001:DB8::1' }), 'cloudflare')).toBe('2001:db8::1');
    for (const junk of ['', 'unknown', '1.2.3', '1.2.3.4:80', '<script>', '999.1.1.1', 'a, b']) {
      expect(clientIp(h({ 'cf-connecting-ip': junk }), 'cloudflare')).toBeNull();
      expect(clientIp(h({ 'x-forwarded-for': junk }), 'caddy')).toBeNull();
    }
  });

  it('no header at all gives no address', () => {
    for (const mode of ['cloudflare', 'caddy', 'none'] as const) {
      expect(clientIp(new Headers(), mode)).toBeNull();
    }
  });
});
