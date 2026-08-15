"use client";
// Client: an interactive dropdown (open/close, outside-click, Escape) hosting
// the sign-out action.
import { useEffect, useRef, useState } from "react";
import { ChevronDown16Regular, SignOut20Regular } from "@fluentui/react-icons";
import { signOutAction } from "@/app/(app)/actions";
import { cn } from "../ui/cn";

const ROLE_LABEL: Record<"ADMIN" | "EMPLOYEE", string> = {
  ADMIN: "Administrator",
  EMPLOYEE: "Employee",
};

export interface UserMenuProps {
  user: { name: string | null; role: "ADMIN" | "EMPLOYEE" };
}

export function UserMenu({ user }: UserMenuProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const name = user.name ?? "Signed in";
  const initials =
    (user.name ?? "")
      .trim()
      .split(/\s+/)
      .map((part) => part[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase() || "?";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex h-control items-center gap-2 rounded px-2 text-body hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        {/* Squared avatar (2px radius) — never circular. */}
        <span
          aria-hidden
          className="flex h-6 w-6 items-center justify-center rounded-sm bg-accent text-caption font-semibold text-on-accent"
        >
          {initials}
        </span>
        <span className="hidden text-left sm:block">
          <span className="block leading-tight text-primary">{name}</span>
          <span className="block text-caption leading-tight text-tertiary">
            {ROLE_LABEL[user.role]}
          </span>
        </span>
        <ChevronDown16Regular aria-hidden className="text-tertiary" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-1 w-56 rounded border border-default bg-surface-raised py-1 shadow-flyout"
        >
          <div className="border-b border-subtle px-3 py-2">
            <div className="truncate text-body text-primary">{name}</div>
            <div className="text-caption text-tertiary">{ROLE_LABEL[user.role]}</div>
          </div>
          <form action={signOutAction}>
            <button
              type="submit"
              role="menuitem"
              className={cn(
                "flex w-full items-center gap-2 px-3 py-2 text-left text-body text-secondary",
                "hover:bg-surface-active hover:text-primary",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              )}
            >
              <SignOut20Regular aria-hidden />
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
