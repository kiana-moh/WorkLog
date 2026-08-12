import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api/error-response";
import { requireUser } from "@/lib/auth/guard";
import { workService } from "@/lib/services";
import { startWorkSchema } from "@/lib/validation/work.schema";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const user = await requireUser();
    const input = startWorkSchema.parse(await request.json());
    // Pass the DB-backed caller: the interval is logged against user.id, and
    // resuming an existing task is ownership-checked (or admin) in the service.
    const result = await workService.startWork(user, input, new Date());
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
