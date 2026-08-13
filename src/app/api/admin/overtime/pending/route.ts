import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api/error-response";
import { requireAdmin } from "@/lib/auth/guard";
import { overtimeService } from "@/lib/services";

// Admin attention queue; per-request, never static.
export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  try {
    await requireAdmin();
    const pending = await overtimeService.listPendingOvertime();
    return NextResponse.json({ pending }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
