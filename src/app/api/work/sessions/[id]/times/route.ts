import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api/error-response";
import { requireUser } from "@/lib/auth/guard";
import { workService } from "@/lib/services";
import { editSessionTimesSchema } from "@/lib/validation/work.schema";

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } },
): Promise<NextResponse> {
  try {
    const user = await requireUser();
    const { newClockIn, newClockOut } = editSessionTimesSchema.parse(await request.json());
    // The service verifies ownership (or admin) against session.userId — the
    // session id from params is never trusted on its own.
    const session = await workService.editSessionTimes(user, params.id, newClockIn, newClockOut);
    return NextResponse.json({ session }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
