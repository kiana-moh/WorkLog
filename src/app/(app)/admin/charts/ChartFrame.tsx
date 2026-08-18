import type { ReactNode } from "react";
import { EmptyState } from "@/components/ui/EmptyState";

/*
 * Server frame shared by the three charts. It renders the literal title (what
 * is measured), an optional caption, the visual chart (a client child), and —
 * always — a visually-hidden data table so the same figures are available to
 * assistive technology and when scripting is off. When there is nothing to
 * plot it renders the literal empty state instead of an empty axis box.
 */
export function ChartFrame({
  title,
  caption,
  isEmpty,
  table,
  children,
}: {
  title: string;
  caption?: string;
  isEmpty: boolean;
  table: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-2 rounded-card border border-subtle bg-surface p-4">
      <div>
        <h3 className="text-subheading font-semibold text-primary">{title}</h3>
        {caption && <p className="mt-0.5 text-caption text-tertiary">{caption}</p>}
      </div>
      {isEmpty ? (
        <EmptyState description="No data for this period." />
      ) : (
        <>
          <div className="h-[280px] w-full" aria-hidden>
            {children}
          </div>
          <div className="sr-only">{table}</div>
        </>
      )}
    </section>
  );
}
