import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api/error-response";
import { requireAdmin } from "@/lib/auth/guard";
import { overtimeService } from "@/lib/services";
import { reviewOvertimeSchema } from "@/lib/validation/admin.schema";

export async function POST(
  request: Request,
  { params }: { params: { id: string } },
): Promise<NextResponse> {
  try {
    const admin = await requireAdmin();
    const { decision, note } = reviewOvertimeSchema.parse(await request.json());
    const approval = await overtimeService.reviewOvertime(
      params.id,
      admin.id,
      decision,
      note,
      new Date(),
    );
    return NextResponse.json({ approval }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
