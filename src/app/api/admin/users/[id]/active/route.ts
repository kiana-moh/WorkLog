import { NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/api/error-response";
import { serializeAdminUser } from "@/lib/api/serializers";
import { requireAdmin } from "@/lib/auth/guard";
import { userService } from "@/lib/services";
import { setActiveSchema } from "@/lib/validation/admin.schema";

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } },
): Promise<NextResponse> {
  try {
    const admin = await requireAdmin();
    const { active } = setActiveSchema.parse(await request.json());
    const user = await userService.setUserActive(params.id, active, admin.id);
    return NextResponse.json({ user: serializeAdminUser(user) }, { status: 200 });
  } catch (error) {
    return toErrorResponse(error);
  }
}
