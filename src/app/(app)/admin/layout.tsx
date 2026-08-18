import { redirect } from "next/navigation";
import { ForbiddenState } from "@/components/shell/ForbiddenState";
import { getCurrentUser } from "@/lib/auth/guard";

/*
 * Server-side role gate for the admin dashboard (/admin/*). A non-admin sees an
 * explicit 403 state rather than a silent redirect; an unauthenticated caller
 * is sent to sign-in (the parent app shell would already have caught this). The
 * API route guards remain the actual protection — this is its UI reflection.
 */
export default async function AdminDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/signin");
  }
  if (user.role !== "ADMIN") {
    return <ForbiddenState />;
  }
  return <>{children}</>;
}
