import { NextResponse } from "next/server";
import { checkCronAuth } from "@/lib/api/cron-auth";
import { toErrorResponse } from "@/lib/api/error-response";
import { githubSyncService } from "@/lib/services";

/**
 * Internal cron endpoint: nightly GitHub issue sync. Called by the in-stack cron
 * container, authenticated by CRON_SECRET, and blocked from the LAN by Nginx.
 *
 * It simply invokes the EXISTING githubSyncService.syncOpenIssues — no sync
 * logic here. The service is resilient (a GitHub outage returns { ok: false },
 * never throws), so this responds 200 with that summary and the caller logs it;
 * the manual, per-user POST /api/github/sync remains the on-demand path.
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  const auth = checkCronAuth(request);
  if (auth === "unconfigured") {
    return NextResponse.json(
      { error: { code: "CRON_NOT_CONFIGURED", message: "CRON_SECRET is not set on the server" } },
      { status: 503 },
    );
  }
  if (auth === "unauthorized") {
    return NextResponse.json(
      { error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 },
    );
  }

  try {
    const summary = await githubSyncService.syncOpenIssues(new Date());
    return NextResponse.json(summary, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
