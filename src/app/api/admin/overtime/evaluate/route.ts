import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api/error-response";
import { requireAdmin } from "@/lib/auth/guard";
import { overtimeService } from "@/lib/services";
import { evaluateOvertimeSchema } from "@/lib/validation/admin.schema";

// Manual/admin trigger for now. A nightly cron will call
// overtimeService.evaluateDay(...) after each workday closes — the service does
// not assume this route is its only caller.
export async function POST(request: Request): Promise<NextResponse> {
  try {
    await requireAdmin();
    const { workDate, userId } = evaluateOvertimeSchema.parse(await request.json());
    const result = userId
      ? await overtimeService.evaluateDay(userId, workDate, new Date())
      : await overtimeService.evaluateDayForAllUsers(workDate, new Date());
    return NextResponse.json({ result }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
