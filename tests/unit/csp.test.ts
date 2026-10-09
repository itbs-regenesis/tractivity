import { describe, expect, it } from 'vitest';
import { buildCsp, newNonce, resolveRequestId } from '@/server/security/csp';

function directive(csp: string, name: string): string {
  const found = csp.split('; ').find((part) => part.startsWith(`${name} `) || part === name);
  return found ?? '';
}

describe('buildCsp', () => {
  const nonce = 'bm9uY2UtdGVzdA==';

  it('allows scripts only through the nonce, never unsafe-inline', () => {
    const csp = buildCsp({ nonce, isDev: false, upgradeInsecure: false });
    const script = directive(csp, 'script-src');
    expect(script).toContain(`'nonce-${nonce}'`);
    expect(script).toContain("'strict-dynamic'");
    expect(script).not.toContain('unsafe-inline');
    expect(script).not.toContain('unsafe-eval');
  });

  it('permits unsafe-eval only in development', () => {
    expect(
      directive(buildCsp({ nonce, isDev: true, upgradeInsecure: false }), 'script-src'),
    ).toContain("'unsafe-eval'");
    expect(
      directive(buildCsp({ nonce, isDev: false, upgradeInsecure: false }), 'script-src'),
    ).not.toContain("'unsafe-eval'");
  });

  it('forbids framing, plugins and foreign form targets', () => {
    const csp = buildCsp({ nonce, isDev: false, upgradeInsecure: false });
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("base-uri 'self'");
  });

  it('declares worker-src explicitly so the service worker still loads under strict-dynamic', () => {
    expect(buildCsp({ nonce, isDev: false, upgradeInsecure: false })).toContain(
      "worker-src 'self'",
    );
  });

  it('keeps every network and font source on the same origin', () => {
    const csp = buildCsp({ nonce, isDev: false, upgradeInsecure: false });
    expect(directive(csp, 'connect-src')).toBe("connect-src 'self'");
    expect(directive(csp, 'font-src')).toBe("font-src 'self'");
    expect(csp).not.toMatch(/https?:\/\//);
  });

  it('upgrades insecure requests only when served over https', () => {
    expect(buildCsp({ nonce, isDev: false, upgradeInsecure: true })).toContain(
      'upgrade-insecure-requests',
    );
    expect(buildCsp({ nonce, isDev: false, upgradeInsecure: false })).not.toContain(
      'upgrade-insecure-requests',
    );
  });
});

describe('newNonce', () => {
  it('is unique per call', () => {
    const seen = new Set(Array.from({ length: 200 }, () => newNonce()));
    expect(seen.size).toBe(200);
  });
});

describe('resolveRequestId', () => {
  it('keeps a well formed id', () => {
    expect(resolveRequestId('req_1234-abcd')).toBe('req_1234-abcd');
  });

  it.each([null, '', 'short', 'has space in it', 'a'.repeat(65), 'bad\r\nheader: x', '<script>'])(
    'replaces an unsafe or missing id (%s)',
    (value) => {
      const result = resolveRequestId(value);
      expect(result).not.toBe(value);
      expect(result).toMatch(/^[0-9a-f-]{36}$/);
    },
  );
});
