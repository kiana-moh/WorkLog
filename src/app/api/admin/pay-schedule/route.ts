import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api/error-response";
import { requireAdmin } from "@/lib/auth/guard";
import { payScheduleService } from "@/lib/services";
import { payScheduleSchema } from "@/lib/validation/paySchedule.schema";

// Admin-only: writes the company pay schedule. Per-request; never static.
export const dynamic = "force-dynamic";

export async function PUT(request: Request): Promise<NextResponse> {
  try {
    const admin = await requireAdmin();
    const body = payScheduleSchema.parse(await request.json());
    const schedule = await payScheduleService.updateSchedule(admin, body);
    return NextResponse.json({ schedule }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
