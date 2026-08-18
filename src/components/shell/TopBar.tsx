"use client";
// Client: derives the page title from the current pathname and hosts the
// interactive user menu.
import { usePathname } from "next/navigation";
import { AttentionBadge } from "./AttentionBadge";
import { titleForPath } from "./nav";
import { UserMenu } from "./UserMenu";

export interface TopBarProps {
  user: { name: string | null; role: "ADMIN" | "EMPLOYEE" };
  /** null for employees (the badge is admin-only); a number for admins. */
  attentionCount: number | null;
}

export function TopBar({ user, attentionCount }: TopBarProps) {
  const pathname = usePathname();
  const title = titleForPath(pathname);

  return (
    <header className="flex h-topbar shrink-0 items-center justify-between gap-4 border-b border-subtle bg-canvas px-4">
      {/* Chrome label, not the page's <h1> (that lives in PageHeader). */}
      <div className="min-w-0 truncate text-subheading font-semibold text-primary">{title}</div>
      <div className="flex items-center gap-2">
        {attentionCount !== null && attentionCount > 0 && (
          <AttentionBadge count={attentionCount} />
        )}
        <UserMenu user={user} />
      </div>
    </header>
  );
}
