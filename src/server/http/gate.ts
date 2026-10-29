import { AppError } from '@/domain/errors';

/**
 * Lets at most `limit` jobs run at once and a few more wait their turn; anything beyond that is
 * turned away with "try again in a few seconds". Used for work that holds a lot of memory (a year
 * of sales written to an Excel file), so that several people asking at the same moment cannot
 * run the process out of memory, which would end the work of everyone, BAs included.
 */
export class Gate {
  private running = 0;
  private readonly waiting: Array<() => void> = [];

  constructor(
    private readonly limit: number,
    private readonly maxWaiting: number,
    private readonly retryAfterSeconds = 5,
  ) {}

  async run<T>(job: () => Promise<T>): Promise<T> {
    if (this.running >= this.limit) {
      if (this.waiting.length >= this.maxWaiting) {
        throw new AppError('RATE_LIMITED', { retryAfterSeconds: this.retryAfterSeconds });
      }
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    } else {
      this.running += 1;
    }
    try {
      return await job();
    } finally {
      const next = this.waiting.shift();
      if (next)
        next(); // hands its place to the next one in line, so `running` stays the same
      else this.running -= 1;
    }
  }
}
