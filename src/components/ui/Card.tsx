import type { ReactNode } from "react";
import { cn } from "./cn";

/*
 * Card — flat surface container. 4px radius (the one place a container may
 * exceed 2px), 1px subtle border, no shadow (static, not floating). Optional
 * header with a title and an action slot.
 */
export interface CardProps {
  title?: ReactNode;
  /** Right-aligned slot in the header (e.g. a Button). */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function Card({ title, action, className, children }: CardProps) {
  const hasHeader = title !== undefined || action !== undefined;
  return (
    <section className={cn("rounded-card border border-subtle bg-surface", className)}>
      {hasHeader && (
        <header className="flex items-center justify-between gap-3 border-b border-subtle px-4 py-3">
          {title !== undefined ? (
            <h2 className="text-subheading font-semibold text-primary">{title}</h2>
          ) : (
            <span />
          )}
          {action}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}
