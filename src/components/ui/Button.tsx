import type { ButtonHTMLAttributes, ReactNode } from "react";
import { ArrowClockwise16Regular } from "@fluentui/react-icons";
import { cn } from "./cn";

/*
 * Button — shared component (no "use client"): a styled <button> that works in
 * both server and client contexts. It carries no state of its own, so consumers
 * in client components may pass onClick; consumers in server components use it
 * as a form submit. Pass a 20px icon for the default size, 16px for small.
 */

type ButtonVariant = "primary" | "secondary" | "subtle" | "danger";
type ButtonSize = "default" | "small";

const VARIANT: Record<ButtonVariant, string> = {
  primary:
    "bg-accent text-on-accent border border-accent hover:bg-accent-hover active:bg-accent-pressed",
  secondary:
    "bg-surface text-primary border border-default hover:bg-surface-raised active:bg-surface-active",
  subtle:
    "bg-transparent text-secondary border border-transparent hover:bg-surface-raised hover:text-primary",
  danger:
    "bg-status-critical text-on-accent border border-status-critical hover:brightness-110 active:brightness-90",
};

const SIZE: Record<ButtonSize, string> = {
  default: "h-control px-3 text-body",
  small: "h-control-sm px-2 text-caption",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Leading icon, shown before the label. Replaced by a spinner while loading. */
  icon?: ReactNode;
  loading?: boolean;
}

export function Button({
  variant = "primary",
  size = "default",
  icon,
  loading = false,
  disabled,
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded font-semibold",
        "transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
        "disabled:cursor-not-allowed disabled:opacity-50",
        VARIANT[variant],
        SIZE[size],
        className,
      )}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? (
        <ArrowClockwise16Regular className="animate-spin" aria-hidden />
      ) : (
        icon
      )}
      {children}
    </button>
  );
}
