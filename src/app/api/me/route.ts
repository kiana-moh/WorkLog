import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api/error-response";
import { serializeMe } from "@/lib/api/serializers";
import { requireUser } from "@/lib/auth/guard";

// Per-user; never static (and keeps `next build` from executing this handler).
export const dynamic = "force-dynamic";

/** Minimal signed-in check surface: who am I, and what role do I have? */
export async function GET(): Promise<NextResponse> {
  try {
    const user = await requireUser();
    // serializeMe whitelists fields — rate/pay can never leak here.
    return NextResponse.json(serializeMe(user), { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
