import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api/error-response";
import { requireUser } from "@/lib/auth/guard";
import { workService } from "@/lib/services";
import { listTasksQuerySchema } from "@/lib/validation/work.schema";

// Per-user response — never static. Without this, `next build` executes GET
// handlers once to probe for static optimization, which would trigger env
// validation in the secret-less Docker builder. Every authenticated GET route
// in this app needs this marker until real auth (cookie reads) makes routes
// implicitly dynamic.
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const user = await requireUser();
    const { searchParams } = new URL(request.url);
    const { status } = listTasksQuerySchema.parse({
      status: searchParams.get("status") ?? undefined,
    });
    const tasks = await workService.listMyTasks(user.id, { status });
    return NextResponse.json({ tasks }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
