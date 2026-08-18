import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api/error-response";
import { requireAdmin } from "@/lib/auth/guard";
import { payService } from "@/lib/services";
import { payPeriodQuerySchema } from "@/lib/validation/pay.schema";

// Admin-only: returns rate and computed pay. Per-request; never static.
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    await requireAdmin();
    const { searchParams } = new URL(request.url);
    const { start, end, userId } = payPeriodQuerySchema.parse({
      start: searchParams.get("start") ?? undefined,
      end: searchParams.get("end") ?? undefined,
      userId: searchParams.get("userId") ?? undefined,
    });
    const pay = await payService.computeUserPeriodPayForUser(userId, start, end);
    return NextResponse.json({ pay }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
