import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api/error-response";
import { requireUser } from "@/lib/auth/guard";
import { workService } from "@/lib/services";
import { editIntervalTimesSchema } from "@/lib/validation/work.schema";

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } },
): Promise<NextResponse> {
  try {
    const user = await requireUser();
    const { newStartedAt, newEndedAt } = editIntervalTimesSchema.parse(await request.json());
    // The service verifies ownership (or admin) against interval.userId — the
    // interval id from params is never trusted on its own.
    const interval = await workService.editIntervalTimes(
      user,
      params.id,
      newStartedAt,
      newEndedAt,
    );
    return NextResponse.json({ interval }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
