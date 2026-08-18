import {
  ChevronRight16Regular,
  Warning16Regular,
} from "@fluentui/react-icons";
import { StatusIndicator } from "@/components/ui/StatusIndicator";
import type { SemanticVariant } from "@/components/ui/Badge";
import type { DrilldownDay } from "@/lib/services/report.service";
import { formatMinutes, formatWorkDate } from "../../format";
import { TaskReceiptList } from "./TaskReceiptList";

/*
 * The per-day pay breakdown. Each day is a native <details> — keyboard
 * operable (Enter/Space) with no client JS — whose summary is the day's figures
 * and whose expanded panel is the task receipts for that day. Columns are
 * fixed-width so the summary rows align under the header; the whole grid scrolls
 * horizontally on a narrow viewport rather than reflowing.
 *
 * Every figure here is a pre-formatted string from the reporting service; the
 * only logic is choosing which status indicator to show.
 */

const COL_DATE = "w-48 shrink-0";
const COL_TIME = "w-16 shrink-0 tabular-nums";
const COL_NUM = "w-24 shrink-0 text-right tabular-nums";
const COL_STATUS = "w-36 shrink-0";
const COL_PAY = "w-28 shrink-0 text-right tabular-nums";
const COL_PAY_WIDE = "w-36 shrink-0 text-right tabular-nums";

function overtimeStatus(day: DrilldownDay): { status: SemanticVariant; label: string } | null {
  if (day.overtimeMinutes === 0) return null;
  switch (day.approvalStatus) {
    case "APPROVED":
      return { status: "success", label: "Approved" };
    case "PENDING":
      return { status: "warning", label: "Pending" };
    case "REJECTED":
      return { status: "critical", label: "Rejected" };
    default:
      return { status: "warning", label: "Not submitted" };
  }
}

export function DayBreakdown({ days }: { days: DrilldownDay[] }) {
  if (days.length === 0) {
    return (
      <p className="rounded-card border border-subtle bg-surface px-3 py-4 text-body text-tertiary">
        No clocked days in this period.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-card border border-subtle bg-surface">
      <div className="min-w-[980px]">
        {/* Header */}
        <div className="flex items-center gap-3 border-b border-default bg-surface-raised px-3 py-2 text-caption uppercase tracking-wide text-tertiary">
          <span className={COL_DATE}>Date</span>
          <span className={COL_TIME}>In</span>
          <span className={COL_TIME}>Out</span>
          <span className={COL_NUM}>Clocked</span>
          <span className={COL_NUM}>Regular</span>
          <span className={COL_NUM}>Overtime</span>
          <span className={COL_STATUS}>Overtime status</span>
          <span className={COL_PAY}>Regular pay</span>
          <span className={COL_PAY_WIDE}>Overtime pay</span>
          <span className={COL_PAY}>Day total</span>
        </div>

        {days.map((day) => {
          const ot = overtimeStatus(day);
          return (
            <details key={day.workDate} className="group border-b border-subtle last:border-0">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-2 text-body hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent">
                <span className={`${COL_DATE} flex items-center gap-1.5`}>
                  <ChevronRight16Regular
                    aria-hidden
                    className="shrink-0 text-tertiary transition-transform group-open:rotate-90"
                  />
                  <span className="text-primary">{formatWorkDate(day.workDate)}</span>
                  {day.over8h && (
                    <Warning16Regular
                      aria-label="Over 8 hours"
                      className="shrink-0 text-status-warning"
                    />
                  )}
                </span>
                <span className={`${COL_TIME} text-secondary`}>{day.clockInLabel}</span>
                <span
                  className={`${COL_TIME} text-secondary`}
                  title={day.sessionCount > 1 ? `${day.sessionCount} sessions this day` : undefined}
                >
                  {day.clockOutLabel}
                  {day.sessionCount > 1 && <span className="text-tertiary"> ·{day.sessionCount}</span>}
                </span>
                <span className={`${COL_NUM} text-secondary`}>{formatMinutes(day.clockedMinutes)}</span>
                <span className={`${COL_NUM} text-secondary`}>{formatMinutes(day.regularMinutes)}</span>
                <span className={`${COL_NUM} text-secondary`}>
                  {day.overtimeMinutes === 0 ? "—" : formatMinutes(day.overtimeMinutes)}
                </span>
                <span className={COL_STATUS}>
                  {ot ? <StatusIndicator status={ot.status} label={ot.label} /> : <span className="text-tertiary">—</span>}
                </span>
                <span className={`${COL_PAY} text-secondary`}>{day.regularDisplay}</span>
                <span className={COL_PAY_WIDE}>
                  {day.overtimeMinutes === 0 ? (
                    <span className="text-tertiary">—</span>
                  ) : day.overtimePayable ? (
                    <span className="text-secondary">{day.overtimeDisplay}</span>
                  ) : (
                    <span className="text-tertiary">
                      {day.overtimeDisplay} <span className="text-status-warning">unapproved</span>
                    </span>
                  )}
                </span>
                <span className={`${COL_PAY} font-semibold text-primary`}>{day.dayTotalDisplay}</span>
              </summary>
              <div className="border-t border-subtle bg-canvas">
                <TaskReceiptList tasks={day.tasks} />
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}
