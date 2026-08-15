import type { ReactNode } from "react";
import { cn } from "./cn";

export type SemanticVariant =
  | "critical"
  | "warning"
  | "success"
  | "info"
  | "neutral";

/*
 * Badge — a small squared status marker. `count`/label form (filled) or `dot`
 * form (a 8px square swatch beside a label). Semantic variants map to the
 * status tokens so the same meaning looks the same everywhere.
 */
const FILL: Record<SemanticVariant, string> = {
  critical: "bg-status-critical text-on-accent",
  warning: "bg-status-warning text-inverse",
  success: "bg-status-success text-inverse",
  info: "bg-status-info text-on-accent",
  neutral: "bg-surface-active text-secondary border border-subtle",
};

const DOT: Record<SemanticVariant, string> = {
  critical: "bg-status-critical",
  warning: "bg-status-warning",
  success: "bg-status-success",
  info: "bg-status-info",
  neutral: "bg-surface-active",
};

export interface BadgeProps {
  variant?: SemanticVariant;
  /** Render the dot form (swatch + label) instead of the filled form. */
  dot?: boolean;
  className?: string;
  children: ReactNode;
}

export function Badge({ variant = "neutral", dot = false, className, children }: BadgeProps) {
  if (dot) {
    return (
      <span className={cn("inline-flex items-center gap-2 text-caption text-secondary", className)}>
        <span className={cn("h-2 w-2 rounded-sm", DOT[variant])} aria-hidden />
        {children}
      </span>
    );
  }
  return (
    <span
      className={cn(
        "inline-flex min-w-[20px] items-center justify-center rounded-sm px-1.5 text-caption font-semibold tabular-nums",
        FILL[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}
