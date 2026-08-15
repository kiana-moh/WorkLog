import type { ReactNode } from "react";
import { cn } from "./cn";

/*
 * PageHeader — the page's semantic <h1>, an optional description (helper text
 * documents the mechanism, not reassurance), and an optional actions slot.
 */
export interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({ title, description, actions, className }: PageHeaderProps) {
  return (
    <div className={cn("flex items-start justify-between gap-4 pb-6", className)}>
      <div className="min-w-0">
        <h1 className="text-title font-semibold text-primary">{title}</h1>
        {description && <p className="mt-1 text-body text-secondary">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
