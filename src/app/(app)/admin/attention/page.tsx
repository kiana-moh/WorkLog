import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusIndicator } from "@/components/ui/StatusIndicator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import { env } from "@/lib/env";
import { resolvePayPeriod, toPaySchedule } from "@/lib/payPeriodResolve";
import { payScheduleService, reportService } from "@/lib/services";
import { workDateFor } from "@/lib/time";
import { formatMinutes, formatWorkDate } from "../format";
import { formatPeriodLabel } from "../period";
import { PeriodBar } from "../PeriodBar";
import { OvertimeReviewControls } from "./OvertimeReviewControls";

export const dynamic = "force-dynamic";

export default async function AttentionPage({
  searchParams,
}: {
  searchParams: { start?: string; end?: string };
}) {
  const tz = env.APP_TIMEZONE;
  const today = workDateFor(new Date(), tz);
  const schedule = await payScheduleService.getSchedule();
  const period = resolvePayPeriod(searchParams, today, schedule);

  const queue = await reportService.getAttentionQueue(period.start, period.reportEnd);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Attention queue"
        description="Overtime awaiting a decision, and finish-time edits made during the selected period."
      />

      {/* Actionable: pending overtime (all pending, not period-scoped). */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-heading font-semibold text-primary">Pending overtime approvals</h2>
          <span className="text-caption text-tertiary">
            Decisions are permanent — a record cannot be re-reviewed once decided.
          </span>
        </div>

        {queue.overtimeItems.length === 0 ? (
          <div className="rounded-card border border-subtle bg-surface">
            <EmptyState description="No items require review." />
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {queue.overtimeItems.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-2 rounded-card border border-subtle bg-surface p-3"
              >
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-body font-semibold text-primary">{item.userName}</span>
                  <span className="text-body text-secondary">{formatWorkDate(item.workDate)}</span>
                  <span className="text-caption tabular-nums text-tertiary">
                    Clocked {formatMinutes(item.totalMinutes)} · {formatMinutes(item.overtimeMinutes)}{" "}
                    over 8 hours
                  </span>
                </div>
                <OvertimeReviewControls id={item.id} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Informational: manually edited finish times in the period. */}
      <section className="flex flex-col gap-3">
        <h2 className="text-heading font-semibold text-primary">Edited finish times</h2>
        <PeriodBar
          basePath="/admin/attention"
          period={period}
          today={today}
          schedule={toPaySchedule(schedule)}
          payday={period.payday}
        />
        <div className="text-caption">
          <StatusIndicator
            status="warning"
            label={`Finish times manually edited during ${formatPeriodLabel(period)}. Informational only — no action is required.`}
          />
        </div>

        {queue.editedIntervals.length === 0 ? (
          <div className="rounded-card border border-subtle bg-surface">
            <EmptyState description="No finish times were edited in this period." />
          </div>
        ) : (
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Employee</TableHeaderCell>
                <TableHeaderCell>Date</TableHeaderCell>
                <TableHeaderCell>Task</TableHeaderCell>
                <TableHeaderCell>Time</TableHeaderCell>
                <TableHeaderCell numeric>Duration</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {queue.editedIntervals.map((e) => (
                <TableRow key={e.intervalId}>
                  <TableCell>{e.userName}</TableCell>
                  <TableCell>{formatWorkDate(e.date)}</TableCell>
                  <TableCell className="max-w-[280px] truncate text-secondary">{e.label}</TableCell>
                  <TableCell className="tabular-nums">
                    {e.startLabel}–{e.finishLabel}
                  </TableCell>
                  <TableCell numeric>{formatMinutes(e.durationMinutes)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
