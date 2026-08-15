import type { ReactNode } from "react";
import { cn } from "./cn";

/*
 * EmptyState — icon + a literal description of the empty condition + an optional
 * action. Copy states the fact only ("No pending overtime approvals."), never
 * reassurance.
 */
export interface EmptyStateProps {
  icon?: ReactNode;
  description: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 px-4 py-12 text-center",
        className,
      )}
    >
      {icon && <div className="text-tertiary">{icon}</div>}
      <p className="max-w-md text-body text-secondary">{description}</p>
      {action}
    </div>
  );
}
