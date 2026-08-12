import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api/error-response";
import { requireUser } from "@/lib/auth/guard";
import { workService } from "@/lib/services";

export async function POST(): Promise<NextResponse> {
  try {
    const user = await requireUser();
    const interval = await workService.finishWork(user.id, new Date());
    return NextResponse.json({ interval }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
