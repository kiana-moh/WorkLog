"use client";
// Client: owns the collapse toggle and persists it to a cookie (survives SSR
// without a flash), and reads the current pathname to mark the active item.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  PanelLeftContract20Regular,
  PanelLeftExpand20Regular,
} from "@fluentui/react-icons";
import { cn } from "../ui/cn";
import { Logo } from "./Logo";
import { NAV_ITEMS, type NavItem } from "./nav";

const COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year

export function Sidebar({
  role,
  initialCollapsed,
  companyName,
}: {
  role: "ADMIN" | "EMPLOYEE";
  initialCollapsed: boolean;
  companyName: string;
}) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const pathname = usePathname();

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `sidebar_collapsed=${next ? "1" : "0"}; path=/; max-age=${COOKIE_MAX_AGE}; samesite=lax`;
  }

  // Admin-only items are filtered out entirely for employees (not rendered).
  const visible = NAV_ITEMS.filter((item) => !item.adminOnly || role === "ADMIN");
  const mainItems = visible.filter((item) => item.section === "main");
  const adminItems = visible.filter((item) => item.section === "admin");

  // Exactly one item is active: the LONGEST href that prefixes the path, so a
  // nested route (/admin/attention) highlights its own item, not the /admin
  // landing that also prefixes it.
  const activeHref =
    visible
      .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
      .sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null;

  return (
    <nav
      aria-label="Primary"
      className={cn(
        "flex h-screen shrink-0 flex-col border-r border-subtle bg-surface",
        collapsed ? "w-sidebar-collapsed" : "w-sidebar",
      )}
    >
      <div
        className={cn(
          "flex h-topbar shrink-0 items-center border-b border-subtle",
          collapsed ? "justify-center px-1" : "px-4",
        )}
      >
        <Logo companyName={companyName} compact={collapsed} />
      </div>

      <div className="flex-1 overflow-y-auto py-2">
        <ul className="flex flex-col gap-0.5 px-2">
          {mainItems.map((item) => (
            <NavLink key={item.href} item={item} activeHref={activeHref} collapsed={collapsed} />
          ))}
        </ul>

        {adminItems.length > 0 && (
          <>
            <div className={cn("mb-1 mt-4", collapsed ? "px-2" : "px-3")}>
              {collapsed ? (
                <div className="border-t border-subtle" />
              ) : (
                <span className="text-caption font-semibold uppercase tracking-wide text-tertiary">
                  Administration
                </span>
              )}
            </div>
            <ul className="flex flex-col gap-0.5 px-2">
              {adminItems.map((item) => (
                <NavLink key={item.href} item={item} activeHref={activeHref} collapsed={collapsed} />
              ))}
            </ul>
          </>
        )}
      </div>

      <div className="shrink-0 border-t border-subtle p-2">
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
          aria-expanded={!collapsed}
          className={cn(
            "flex h-control w-full items-center gap-3 rounded px-2 text-secondary",
            "hover:bg-surface-raised hover:text-primary",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
            collapsed && "justify-center",
          )}
        >
          {collapsed ? (
            <PanelLeftExpand20Regular aria-hidden />
          ) : (
            <PanelLeftContract20Regular aria-hidden />
          )}
          {!collapsed && <span className="text-body">Collapse</span>}
        </button>
      </div>
    </nav>
  );
}

function NavLink({
  item,
  activeHref,
  collapsed,
}: {
  item: NavItem;
  activeHref: string | null;
  collapsed: boolean;
}) {
  const active = item.href === activeHref;
  const Icon = active ? item.iconActive : item.icon;
  return (
    <li>
      <Link
        href={item.href}
        aria-current={active ? "page" : undefined}
        aria-label={collapsed ? item.label : undefined}
        className={cn(
          "flex h-control items-center gap-3 rounded border-l-2 px-2 text-body",
          collapsed && "justify-center",
          active
            ? "border-brand bg-surface-active text-primary"
            : "border-transparent text-secondary hover:bg-surface-raised hover:text-primary",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
        )}
      >
        <Icon aria-hidden className="shrink-0" />
        <span className={cn(collapsed && "sr-only")}>{item.label}</span>
      </Link>
    </li>
  );
}
