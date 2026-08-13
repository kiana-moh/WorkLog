import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

/**
 * Authentication for the internal cron endpoints (/api/internal/cron/*).
 *
 * These endpoints are called only by the in-stack cron container over the
 * private Docker network, and Nginx additionally blocks /api/internal/ from the
 * LAN — so this bearer check is defence-in-depth, not the only barrier. The
 * comparison is constant-time so a wrong token cannot be discovered by timing.
 *
 *   - "unconfigured": CRON_SECRET is not set. The caller should surface a 503,
 *     because acting would silently run unauthenticated.
 *   - "unauthorized": token missing or wrong -> 401.
 *   - "ok": proceed.
 */
export type CronAuthResult = "ok" | "unauthorized" | "unconfigured";

export function checkCronAuth(request: Request): CronAuthResult {
  const secret = env.CRON_SECRET;
  if (!secret) {
    return "unconfigured";
  }
  const provided = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;

  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  // timingSafeEqual requires equal lengths; an unequal length is itself a
  // mismatch. (The length of the fixed expected string is not a useful secret.)
  if (a.length !== b.length) {
    return "unauthorized";
  }
  return timingSafeEqual(a, b) ? "ok" : "unauthorized";
}
