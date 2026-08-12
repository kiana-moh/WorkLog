import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api/error-response";
import { requireUser } from "@/lib/auth/guard";
import { sessionService } from "@/lib/services";
import { clockInSchema } from "@/lib/validation/session.schema";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const user = await requireUser();
    const { location } = clockInSchema.parse(await request.json());
    const session = await sessionService.clockIn(user.id, location, new Date());
    return NextResponse.json({ session }, { status: 201 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
