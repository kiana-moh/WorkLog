"use client";
// Client: the only interactivity is column sorting (local state). Every figure
// is passed in already computed by the reporting service; this component sorts
// rows and renders them — it performs no aggregation and no money math.
import Link from "next/link";
import { useState } from "react";
import { Building16Regular, Home16Regular } from "@fluentui/react-icons";
import { StatusIndicator } from "@/components/ui/StatusIndicator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import type { CompanyTotals, TeamRow } from "@/lib/services/report.service";
import { formatMinutes } from "./format";

type SortKey = "name" | "status" | "hours" | "amount" | "attention";
type SortDir = "asc" | "desc";

const RATE_SETTINGS_HREF = "/settings";

export function TeamTable({
  rows,
  totals,
  periodQuery,
}: {
  rows: TeamRow[];
  totals: CompanyTotals;
  periodQuery: string;
}) {
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  function onSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      // Text sorts default ascending; the numeric columns default descending
      // (largest first) because that is what an admin scans for.
      setSortDir(key === "name" ? "asc" : "desc");
    }
  }

  const sorted = [...rows].sort((a, b) => {
    // Rate-unset rows have no amount — keep them last in BOTH directions, so
    // reversing the amount sort never floats "Rate not set" to the top.
    if (sortKey === "amount") {
      if (a.totalPayableCents === null && b.totalPayableCents === null) {
        return a.name.localeCompare(b.name);
      }
      if (a.totalPayableCents === null) return 1;
      if (b.totalPayableCents === null) return -1;
    }
    return cmp(a, b, sortKey) * (sortDir === "asc" ? 1 : -1);
  });
  const dirFor = (key: SortKey) => (sortKey === key ? sortDir : null);

  return (
    <div className="flex flex-col gap-2">
      <Table>
        <TableHead>
          <TableRow>
            <TableHeaderCell
              sortable
              sortDirection={dirFor("attention")}
              onSort={() => onSort("attention")}
            >
              Attention
            </TableHeaderCell>
            <TableHeaderCell sortable sortDirection={dirFor("name")} onSort={() => onSort("name")}>
              Employee
            </TableHeaderCell>
            <TableHeaderCell sortable sortDirection={dirFor("status")} onSort={() => onSort("status")}>
              Status
            </TableHeaderCell>
            <TableHeaderCell
              numeric
              sortable
              sortDirection={dirFor("hours")}
              onSort={() => onSort("hours")}
            >
              Hours this period
            </TableHeaderCell>
            <TableHeaderCell
              numeric
              sortable
              sortDirection={dirFor("amount")}
              onSort={() => onSort("amount")}
            >
              Total due this period
            </TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {sorted.map((row) => (
            <TableRow key={row.userId}>
              <TableCell>
                {row.attentionCount > 0 ? (
                  <StatusIndicator
                    status="critical"
                    label={`${row.attentionCount} to review`}
                  />
                ) : (
                  <span className="text-tertiary">—</span>
                )}
              </TableCell>
              <TableCell>
                <Link
                  href={`/admin/team/${row.userId}${periodQuery}`}
                  className="text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {row.name}
                </Link>
              </TableCell>
              <TableCell>
                <StatusCell row={row} />
              </TableCell>
              <TableCell numeric>{formatMinutes(row.periodMinutes)}</TableCell>
              <TableCell numeric>
                {row.rateSet ? (
                  <span className="text-primary">{row.totalPayableDisplay}</span>
                ) : (
                  <Link
                    href={RATE_SETTINGS_HREF}
                    className="text-tertiary hover:text-secondary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    title="Set rate in Team settings"
                  >
                    Rate not set
                  </Link>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <tfoot className="border-t border-default bg-surface-raised">
          <tr>
            <td className="h-row px-3 text-caption uppercase tracking-wide text-tertiary" colSpan={3}>
              Company total
            </td>
            <td className="h-row px-3 text-right tabular-nums text-primary">
              {formatMinutes(totals.totalClockedMinutes)}
            </td>
            <td className="h-row px-3 text-right tabular-nums font-semibold text-primary">
              {totals.totalPayableDisplay}
            </td>
          </tr>
        </tfoot>
      </Table>

      <p className="text-caption text-tertiary">
        {totals.unsetRateCount} {totals.unsetRateCount === 1 ? "employee has" : "employees have"} no
        rate set (excluded from the payable total). {totals.excludedOpenSessionCount} open{" "}
        {totals.excludedOpenSessionCount === 1 ? "session is" : "sessions are"} excluded — the total
        omits work in progress.
      </p>
    </div>
  );
}

function StatusCell({ row }: { row: TeamRow }) {
  if (!row.clockedIn) {
    return <StatusIndicator status="neutral" label="Clocked out" />;
  }
  const LocationIcon = row.location === "HOME" ? Home16Regular : Building16Regular;
  return (
    <span className="inline-flex items-center gap-1.5">
      <StatusIndicator status="success" label="Clocked in" />
      {row.clockInLabel && (
        <span className="text-caption tabular-nums text-tertiary">since {row.clockInLabel}</span>
      )}
      <span className="inline-flex items-center gap-1 text-caption text-tertiary">
        <LocationIcon aria-hidden />
        {row.location === "HOME" ? "Home" : "Office"}
      </span>
    </span>
  );
}

/** Ascending comparator; rate-unset amounts sort last regardless of direction. */
function cmp(a: TeamRow, b: TeamRow, key: SortKey): number {
  switch (key) {
    case "name":
      return a.name.localeCompare(b.name);
    case "attention":
      return a.attentionCount - b.attentionCount || a.name.localeCompare(b.name);
    case "hours":
      return a.periodMinutes - b.periodMinutes || a.name.localeCompare(b.name);
    case "status":
      return Number(a.clockedIn) - Number(b.clockedIn) || a.name.localeCompare(b.name);
    case "amount":
      // Null amounts are handled (pinned last) before this runs.
      return (a.totalPayableCents ?? 0) - (b.totalPayableCents ?? 0) || a.name.localeCompare(b.name);
  }
}
