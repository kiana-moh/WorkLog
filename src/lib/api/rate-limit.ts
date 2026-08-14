/**
 * A minimal in-process, sliding-window rate limiter.
 *
 * Scope and intent: Worklog runs as a SINGLE app container (see
 * docker-compose.prod.yml — the app service is not replicated), so an in-memory
 * limiter is sufficient and correct; there is no second instance whose counter
 * would diverge. If the app is ever horizontally scaled this must move to a
 * shared store (e.g. Postgres or Redis) — documented here so that trade-off is
 * explicit rather than silent.
 *
 * The window is a sliding log of hit timestamps per key. It is pure aside from
 * the clock, which is injectable (`now`) so behaviour is deterministically
 * testable without faking time globally.
 */

export interface RateLimitResult {
  allowed: boolean;
  /** Seconds until the caller may retry. 0 when allowed. */
  retryAfterSeconds: number;
}

export interface RateLimiter {
  /**
   * Records an attempt for `key` and reports whether it is within the limit.
   * `now` defaults to the wall clock; pass it explicitly in tests.
   */
  check(key: string, now?: number): RateLimitResult;
  /** Drops all recorded state. Intended for tests. */
  clear(): void;
}

export interface RateLimiterOptions {
  /** Length of the rolling window, in milliseconds. */
  windowMs: number;
  /** Maximum number of allowed hits per key within the window. */
  max: number;
}

export function createRateLimiter({ windowMs, max }: RateLimiterOptions): RateLimiter {
  // key -> ascending list of hit timestamps still inside the window.
  const hits = new Map<string, number[]>();

  return {
    check(key: string, now: number = Date.now()): RateLimitResult {
      const windowStart = now - windowMs;
      const recent = (hits.get(key) ?? []).filter((t) => t > windowStart);

      if (recent.length >= max) {
        // The oldest hit in the window is what must age out before the next is
        // allowed; report the wait until then (at least 1s so a client backs off).
        const retryAfterSeconds = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
        hits.set(key, recent);
        return { allowed: false, retryAfterSeconds };
      }

      recent.push(now);
      hits.set(key, recent);
      return { allowed: true, retryAfterSeconds: 0 };
    },

    clear(): void {
      hits.clear();
    },
  };
}
