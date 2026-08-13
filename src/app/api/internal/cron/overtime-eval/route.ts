import { NextResponse } from "next/server";
import { checkCronAuth } from "@/lib/api/cron-auth";
import { toErrorResponse } from "@/lib/api/error-response";
import { env } from "@/lib/env";
import { overtimeService } from "@/lib/services";
import { previousDate, workDateFor } from "@/lib/time";

/**
 * Internal cron endpoint: nightly overtime evaluation. Called by the in-stack
 * cron container, authenticated by CRON_SECRET, blocked from the LAN by Nginx.
 *
 * It evaluates the PREVIOUS completed calendar day (in APP_TIMEZONE) for every
 * user via the EXISTING overtimeService.evaluateDayForAllUsers — never "today",
 * matching the Step 8 rule that only completed days persist overtime records.
 * The date is computed here (server-side, using the tested time helpers) so the
 * cron job itself stays a dumb trigger.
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
    const now = new Date();
    const targetDay = previousDate(workDateFor(now, env.APP_TIMEZONE));
    const results = await overtimeService.evaluateDayForAllUsers(targetDay, now);

    const count = (outcome: string) => results.filter((r) => r.outcome === outcome).length;
    return NextResponse.json(
      {
        workDate: targetDay,
        users: results.length,
        created: count("created"),
        updated: count("updated"),
        skippedDecided: count("skipped-decided"),
        noOvertime: count("no-overtime"),
      },
      { status: 200 },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
