import { monitorEventLoopDelay } from 'node:perf_hooks';

/**
 * Numbers about the running process, for load tests and for looking into a slow server. They are
 * only served by /api/health when RUNTIME_STATS=on (off by default: nothing about the process is
 * shown to the public).
 */
const holder = globalThis as unknown as { __uriageLoop?: ReturnType<typeof monitorEventLoopDelay> };

export function startRuntimeStats(): void {
  if (holder.__uriageLoop) return;
  holder.__uriageLoop = monitorEventLoopDelay({ resolution: 10 });
  holder.__uriageLoop.enable();
}

const ms = (nanoseconds: number) => Math.round(nanoseconds / 10_000) / 100;

/** Event loop delay since the last call (then reset), memory in megabytes. */
export function runtimeStats() {
  const loop = holder.__uriageLoop;
  const memory = process.memoryUsage();
  const stats = {
    rssMb: Math.round(memory.rss / 1_048_576),
    heapUsedMb: Math.round(memory.heapUsed / 1_048_576),
    eventLoopMeanMs: loop ? ms(loop.mean) : null,
    eventLoopP99Ms: loop ? ms(loop.percentile(99)) : null,
    eventLoopMaxMs: loop ? ms(loop.max) : null,
  };
  loop?.reset();
  return stats;
}
