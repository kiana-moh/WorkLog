import type { ReactNode, ThHTMLAttributes } from "react";
import {
  ArrowSort16Regular,
  ChevronDown16Regular,
  ChevronUp16Regular,
} from "@fluentui/react-icons";
import { cn } from "./cn";

/*
 * Table — composable, styled table primitives. 36px rows, hover state on body
 * rows, tabular-nums on numeric cells so figures align, and a sortable-column
 * affordance. Empty state: render <TableEmptyRow> spanning the columns.
 *
 * Shared components: the header cell may take onSort from a client consumer;
 * everything else is presentational.
 */

export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto rounded-card border border-subtle", className)}>
      <table className="w-full border-collapse text-body">{children}</table>
    </div>
  );
}

export function TableHead({ children }: { children: ReactNode }) {
  return (
    <thead className="border-b border-default bg-surface-raised text-caption uppercase tracking-wide text-tertiary">
      {children}
    </thead>
  );
}

export function TableBody({ children }: { children: ReactNode }) {
  return <tbody>{children}</tbody>;
}

type SortDirection = "asc" | "desc";

export interface TableHeaderCellProps
  extends Omit<ThHTMLAttributes<HTMLTableCellElement>, "onClick"> {
  numeric?: boolean;
  sortable?: boolean;
  sortDirection?: SortDirection | null;
  onSort?: () => void;
  children?: ReactNode;
}

export function TableHeaderCell({
  numeric = false,
  sortable = false,
  sortDirection = null,
  onSort,
  className,
  children,
  ...props
}: TableHeaderCellProps) {
  const SortIcon =
    sortDirection === "asc"
      ? ChevronUp16Regular
      : sortDirection === "desc"
        ? ChevronDown16Regular
        : ArrowSort16Regular;

  const content = (
    <span
      className={cn(
        "inline-flex items-center gap-1",
        numeric && "flex-row-reverse",
      )}
    >
      {children}
      {sortable && (
        <SortIcon
          aria-hidden
          className={sortDirection ? "text-secondary" : "text-tertiary"}
        />
      )}
    </span>
  );

  return (
    <th
      scope="col"
      aria-sort={
        sortable
          ? sortDirection === "asc"
            ? "ascending"
            : sortDirection === "desc"
              ? "descending"
              : "none"
          : undefined
      }
      className={cn(
        "h-row px-3 font-semibold",
        numeric ? "text-right tabular-nums" : "text-left",
        className,
      )}
      {...props}
    >
      {sortable && onSort ? (
        <button
          type="button"
          onClick={onSort}
          className="inline-flex items-center rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          {content}
        </button>
      ) : (
        content
      )}
    </th>
  );
}

export function TableRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <tr className={cn("border-b border-subtle last:border-0 hover:bg-surface-raised", className)}>
      {children}
    </tr>
  );
}

export function TableCell({
  numeric = false,
  className,
  children,
}: {
  numeric?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <td
      className={cn(
        "h-row px-3 text-secondary",
        numeric ? "text-right tabular-nums" : "text-left",
        className,
      )}
    >
      {children}
    </td>
  );
}

/** Full-width row for an empty table body — pass an <EmptyState> as children. */
export function TableEmptyRow({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan}>{children}</td>
    </tr>
  );
}
