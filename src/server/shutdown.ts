/**
 * Stopping the app on purpose (a deploy, a restart, `docker stop`) without cutting anybody off.
 *
 * Next closes its listener on SIGTERM and finishes the requests being served, but it then waits for
 * every keep-alive connection to time out (65 seconds here, set above the idle time of any proxy in
 * front), and Docker gives up after 20 and kills the process. So this watches the API requests
 * that are in flight, and once there are none exits by itself. Pages are not counted: they finish
 * in milliseconds, which the short pause before exiting covers.
 */
const holder = globalThis as unknown as { __uriageInFlight?: number };

/** Call when an API request starts; call the function it returns when the request is done. */
export function requestStarted(): () => void {
  holder.__uriageInFlight = (holder.__uriageInFlight ?? 0) + 1;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    holder.__uriageInFlight = Math.max(0, (holder.__uriageInFlight ?? 1) - 1);
  };
}

export const inFlight = (): number => holder.__uriageInFlight ?? 0;

export type ExitOptions = {
  /** The longest to wait for requests that do not finish. */
  maxWaitMs?: number;
  /** Pause after the last request, so its answer is on the wire. */
  settleMs?: number;
  exit?: (code: number) => void;
  count?: () => number;
};

/** Returns the handler for SIGTERM and SIGINT. Only the first signal starts the wait. */
export function gracefulExit(options: ExitOptions = {}): (signal: 'SIGTERM' | 'SIGINT') => void {
  const maxWaitMs = options.maxWaitMs ?? 15_000;
  const settleMs = options.settleMs ?? 500;
  const exit = options.exit ?? ((code: number) => process.exit(code));
  const count = options.count ?? inFlight;
  let started = false;

  return (signal) => {
    if (started) return;
    started = true;
    const code = signal === 'SIGINT' ? 130 : 143;
    const deadline = Date.now() + maxWaitMs;
    const check = () => {
      if (count() === 0 || Date.now() >= deadline) {
        setTimeout(() => exit(code), settleMs);
        return;
      }
      setTimeout(check, 100);
    };
    check();
  };
}

export function installGracefulExit(): void {
  const handler = gracefulExit();
  process.on('SIGTERM', () => handler('SIGTERM'));
  process.on('SIGINT', () => handler('SIGINT'));
}
