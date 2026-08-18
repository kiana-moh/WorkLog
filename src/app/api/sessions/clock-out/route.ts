import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api/error-response";
import { requireUser } from "@/lib/auth/guard";
import { sessionService } from "@/lib/services";

export async function POST(): Promise<NextResponse> {
  try {
    const user = await requireUser();
    const result = await sessionService.clockOut(user.id, new Date());
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
