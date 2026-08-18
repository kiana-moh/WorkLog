import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api/error-response";
import { requireUser } from "@/lib/auth/guard";
import { githubSyncService } from "@/lib/services";
import { listIssuesQuerySchema } from "@/lib/validation/github.schema";

// Per-user, cache-backed read — never static. force-dynamic also keeps
// `next build` from executing this handler (which would touch env in the
// secret-less Docker builder).
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    await requireUser();
    const { searchParams } = new URL(request.url);
    const { query, repo } = listIssuesQuerySchema.parse({
      query: searchParams.get("query") ?? undefined,
      repo: searchParams.get("repo") ?? undefined,
    });
    const issues = await githubSyncService.listOpenIssues({ query, repo });
    return NextResponse.json({ issues }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
