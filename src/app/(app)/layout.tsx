import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Sidebar } from "@/components/shell/Sidebar";
import { TopBar } from "@/components/shell/TopBar";
import { ToastProvider } from "@/components/ui/Toast";
import { getCurrentUser } from "@/lib/auth/guard";
import { env } from "@/lib/env";
import { overtimeService } from "@/lib/services";

/*
 * The authenticated application shell. Route protection lives here (a
 * layout-level server check) rather than in middleware: the session is
 * database-backed via the Prisma adapter, which cannot run in the Edge
 * middleware runtime. Unauthenticated (or deactivated) callers are redirected
 * to the sign-in surface. Admin-only pages additionally verify role in the
 * nested admin layout.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/signin");
  }

  const collapsed = cookies().get("sidebar_collapsed")?.value === "1";

  // Attention count: admin-only. Employees never receive this value.
  const attentionCount =
    user.role === "ADMIN" ? (await overtimeService.listPendingOvertime()).length : null;

  return (
    <ToastProvider>
      <div className="flex h-screen overflow-hidden bg-canvas">
        <Sidebar role={user.role} initialCollapsed={collapsed} companyName={env.COMPANY_NAME} />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar
            user={{ name: user.name, role: user.role }}
            attentionCount={attentionCount}
          />
          <main className="flex-1 overflow-y-auto">
            <div className="mx-auto max-w-6xl px-6 py-6">{children}</div>
          </main>
        </div>
      </div>
    </ToastProvider>
  );
}
