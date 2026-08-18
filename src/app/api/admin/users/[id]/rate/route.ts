import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api/error-response";
import { requireAdmin } from "@/lib/auth/guard";
import { userService } from "@/lib/services";
import { setRateSchema } from "@/lib/validation/paySchedule.schema";

// Admin-only: sets one employee's hourly rate (integer cents). Per-request.
export const dynamic = "force-dynamic";

export async function PUT(
  request: Request,
  { params }: { params: { id: string } },
): Promise<NextResponse> {
  try {
    const admin = await requireAdmin();
    const { rateCents } = setRateSchema.parse(await request.json());
    const user = await userService.setRate(admin, params.id, rateCents);
    return NextResponse.json({ user }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
