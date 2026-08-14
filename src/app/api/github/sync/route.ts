import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api/error-response";
import { githubSyncRateLimiter } from "@/lib/api/github-sync-rate-limit";
import { requireUser } from "@/lib/auth/guard";
import { githubSyncService } from "@/lib/services";
import { RateLimitedError } from "@/lib/services/errors";

// Per-user, cache-backed write — never static. force-dynamic also keeps
// `next build` from executing this handler (which would touch env in the
// secret-less Docker builder).
export const dynamic = "force-dynamic";

/**
 * On-demand GitHub refresh, for ANY authenticated user (relaxed from admin-only
 * in Step 15): an employee assigned an issue mid-day can refresh the picker
 * cache themselves rather than wait for the 02:00 nightly sync or find an admin.
 * It is read-only against the org (it only refreshes the local cache), and the
 * nightly cron keeps the cache fresh without anyone acting.
 *
 * Rate limited to one refresh per user per minute (githubSyncRateLimiter) so the
 * endpoint cannot be used to hammer the GitHub API.
 */
export async function POST(): Promise<NextResponse> {
  try {
    const user = await requireUser();

    const decision = githubSyncRateLimiter.check(user.id);
    if (!decision.allowed) {
      throw new RateLimitedError(
        decision.retryAfterSeconds,
        "A refresh was requested recently. Try again in a moment.",
      );
    }

    const summary = await githubSyncService.syncOpenIssues(new Date());
    // The sync service degrades gracefully and never throws for a GitHub
    // outage: a failed sync returns ok:false in the body while the cached
    // picker stays served, so the endpoint itself responds 200.
    return NextResponse.json(summary, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
