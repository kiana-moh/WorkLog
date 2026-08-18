import type { FC } from "react";
import {
  CheckmarkCircle16Regular,
  Circle16Regular,
  ErrorCircle16Regular,
  Info16Regular,
  type FluentIconsProps,
  Warning16Regular,
} from "@fluentui/react-icons";
import type { SemanticVariant } from "./Badge";
import { cn } from "./cn";

/*
 * StatusIndicator — an icon + label pair driven by a semantic status, so a
 * given meaning (e.g. "needs attention") renders identically everywhere it
 * appears. Inline 16px icons.
 */
const ICON: Record<SemanticVariant, FC<FluentIconsProps>> = {
  critical: ErrorCircle16Regular,
  warning: Warning16Regular,
  success: CheckmarkCircle16Regular,
  info: Info16Regular,
  neutral: Circle16Regular,
};

const COLOR: Record<SemanticVariant, string> = {
  critical: "text-status-critical",
  warning: "text-status-warning",
  success: "text-status-success",
  info: "text-status-info",
  neutral: "text-tertiary",
};

export interface StatusIndicatorProps {
  status: SemanticVariant;
  label: string;
  className?: string;
}

export function StatusIndicator({ status, label, className }: StatusIndicatorProps) {
  const Icon = ICON[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-body", COLOR[status], className)}>
      <Icon aria-hidden />
      <span className="text-secondary">{label}</span>
    </span>
  );
}
