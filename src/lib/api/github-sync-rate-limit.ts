import { createRateLimiter } from "./rate-limit";

/**
 * The shared limiter for on-demand GitHub refreshes: one per user per minute.
 *
 * It lives in its own module (not the route file) for two reasons: Next.js route
 * modules may only export route handlers and a few reserved config names, and
 * tests need a handle on the singleton to reset it between cases. Module-scoped
 * so its counters persist across requests for the life of the app container —
 * see the note in rate-limit.ts on the single-instance assumption.
 */
export const githubSyncRateLimiter = createRateLimiter({ windowMs: 60_000, max: 1 });
