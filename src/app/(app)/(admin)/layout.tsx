import { redirect } from "next/navigation";
import { ForbiddenState } from "@/components/shell/ForbiddenState";
import { getCurrentUser } from "@/lib/auth/guard";

/*
 * Server-side role gate for admin pages. A non-admin sees an explicit 403 state
 * (not a silent redirect); an unauthenticated caller is sent to sign-in (the
 * parent shell would have caught this already). The real protection remains the
 * API route guards — this is the UI reflection.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/signin");
  }
  if (user.role !== "ADMIN") {
    return <ForbiddenState />;
  }
  return <>{children}</>;
}
