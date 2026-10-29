import { describe, expect, it } from 'vitest';
import { Gate } from '@/server/http/gate';

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('Gate', () => {
  it('runs at most `limit` jobs at once, queues a few, and turns the rest away', async () => {
    const gate = new Gate(2, 2);
    let running = 0;
    let peak = 0;
    const job = async () => {
      running += 1;
      peak = Math.max(peak, running);
      await pause(30);
      running -= 1;
      return 'done';
    };
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => gate.run(job)));
    expect(peak).toBe(2);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(4);
    const refused = results.filter((r) => r.status === 'rejected');
    expect(refused).toHaveLength(2);
    expect((refused[0] as PromiseRejectedResult).reason).toMatchObject({ code: 'RATE_LIMITED' });
  });

  it('frees its place when a job fails, and goes on with the queue', async () => {
    const gate = new Gate(1, 2);
    const failing = gate.run(async () => {
      await pause(10);
      throw new Error('boom');
    });
    const next = gate.run(async () => 'after');
    await expect(failing).rejects.toThrow('boom');
    await expect(next).resolves.toBe('after');
    await expect(gate.run(async () => 'again')).resolves.toBe('again');
  });
});
