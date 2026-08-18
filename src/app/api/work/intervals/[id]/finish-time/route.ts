import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api/error-response";
import { requireUser } from "@/lib/auth/guard";
import { workService } from "@/lib/services";
import { editFinishTimeSchema } from "@/lib/validation/work.schema";

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } },
): Promise<NextResponse> {
  try {
    const user = await requireUser();
    const { newEndedAt } = editFinishTimeSchema.parse(await request.json());
    // The service verifies ownership (or admin) against interval.userId using
    // this DB-backed caller — the interval id from params is never trusted alone.
    const interval = await workService.editFinishTime(user, params.id, newEndedAt);
    return NextResponse.json({ interval }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
