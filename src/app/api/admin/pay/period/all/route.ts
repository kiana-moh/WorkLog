import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api/error-response";
import { requireAdmin } from "@/lib/auth/guard";
import { payService } from "@/lib/services";
import { payPeriodAllQuerySchema } from "@/lib/validation/pay.schema";

// Admin-only: whole-company payroll view (rate + pay). Per-request; never static.
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    await requireAdmin();
    const { searchParams } = new URL(request.url);
    const { start, end } = payPeriodAllQuerySchema.parse({
      start: searchParams.get("start") ?? undefined,
      end: searchParams.get("end") ?? undefined,
    });
    const result = await payService.computeAllUsersPeriodPay(start, end);
    return NextResponse.json({ result }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
