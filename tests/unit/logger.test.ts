import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createLogger } from '@/server/logger';

function capture(): { lines: () => Record<string, unknown>[]; stream: Writable } {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      chunks.push(chunk.toString());
      done();
    },
  });
  return {
    stream,
    lines: () =>
      chunks
        .join('')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

describe('logger', () => {
  it('emits structured JSON with a level label and service name', () => {
    const { stream, lines } = capture();
    createLogger('info', stream).info({ requestId: 'abc' }, 'hello');
    const [line] = lines();
    expect(line).toMatchObject({ level: 'info', service: 'uriage-sales', requestId: 'abc' });
    expect(line?.msg).toBe('hello');
  });

  it('redacts passwords, tokens, cookies and push endpoints', () => {
    const { stream, lines } = capture();
    // Secret values are distinctive so they cannot collide with key names in the output.
    const secrets = [
      'LEAK-top-password',
      'LEAK-nested-password',
      'LEAK-session-token',
      'LEAK-cookie-value',
      'LEAK-bearer-value',
      'LEAK-push-endpoint',
      'LEAK-push-key',
      'LEAK-push-auth',
    ];
    createLogger('info', stream).info(
      {
        password: secrets[0],
        user: { password: secrets[1], token: secrets[2] },
        req: { headers: { cookie: secrets[3], authorization: secrets[4] } },
        subscription: { endpoint: secrets[5], p256dh: secrets[6], auth: secrets[7] },
      },
      'sensitive',
    );
    const text = JSON.stringify(lines());
    for (const secret of secrets) {
      expect(text).not.toContain(secret);
    }
    expect(text).toContain('[redacted]');
  });

  it('respects the configured level', () => {
    const { stream, lines } = capture();
    createLogger('warn', stream).info('dropped');
    expect(lines()).toHaveLength(0);
  });
});
