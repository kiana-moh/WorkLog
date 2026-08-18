import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft16Regular } from "@fluentui/react-icons";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusIndicator } from "@/components/ui/StatusIndicator";
import { env } from "@/lib/env";
import { resolvePayPeriod, toPaySchedule } from "@/lib/payPeriodResolve";
import { payScheduleService, reportService } from "@/lib/services";
import { UserNotFoundError } from "@/lib/services/errors";
import type { TaskReceipt } from "@/lib/services/report.service";
import { workDateFor } from "@/lib/time";
import { formatMinutes, formatWorkDate } from "../../format";
import { formatPeriodLabel, periodHref } from "../../period";
import { PeriodBar } from "../../PeriodBar";
import { DayBreakdown } from "./DayBreakdown";
import { TaskReceiptList } from "./TaskReceiptList";

export const dynamic = "force-dynamic";

export default async function EmployeeDrilldownPage({
  params,
  searchParams,
}: {
  params: { userId: string };
  searchParams: { start?: string; end?: string };
}) {
  const tz = env.APP_TIMEZONE;
  const today = workDateFor(new Date(), tz);
  const schedule = await payScheduleService.getSchedule();
  const period = resolvePayPeriod(searchParams, today, schedule);

  let detail;
  try {
    detail = await reportService.getEmployeeDetail(params.userId, period.start, period.reportEnd);
  } catch (error) {
    if (error instanceof UserNotFoundError) {
      notFound();
    }
    throw error;
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Link
          href={`/admin${periodHref("", period)}`}
          className="inline-flex w-fit items-center gap-1 text-body text-tertiary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <ArrowLeft16Regular aria-hidden />
          Team overview
        </Link>
        <PageHeader title={detail.name} description={formatPeriodLabel(period)} />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Metric label="Rate">{detail.rateDisplay ?? <Muted>Not set</Muted>}</Metric>
        <Metric label="Total payable">
          {detail.totalPayableDisplay ? (
            <span className="font-semibold">{detail.totalPayableDisplay}</span>
          ) : (
            <Muted>Rate not set</Muted>
          )}
        </Metric>
        <Metric label="Clocked">{formatMinutes(detail.totalClockedMinutes)}</Metric>
        <Metric label="Overtime">{formatMinutes(detail.totalOvertimeMinutes)}</Metric>
      </div>

      <PeriodBar
        basePath={`/admin/team/${params.userId}`}
        period={period}
        today={today}
        schedule={toPaySchedule(schedule)}
        payday={period.payday}
      />

      <p className="rounded border border-subtle bg-surface px-3 py-2 text-caption text-tertiary">
        Pay is computed from clocked session time. The task entries under each day explain how that
        time was spent; they do not themselves drive pay.
      </p>

      {detail.days ? (
        <DayBreakdown days={detail.days} />
      ) : (
        <RateUnsetReceipts receiptsByDate={detail.receiptsByDate} />
      )}
    </div>
  );
}

function Metric({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-card border border-subtle bg-surface px-3 py-2">
      <span className="text-caption text-tertiary">{label}</span>
      <span className="text-subheading tabular-nums text-primary">{children}</span>
    </div>
  );
}

function Muted({ children }: { children: ReactNode }) {
  return <span className="text-body text-tertiary">{children}</span>;
}

/*
 * When the rate is unset no pay is computed, so the day-by-day pay table would
 * be all blanks. Instead state that plainly and still show the task receipts —
 * the "what they worked on" is knowable without a rate.
 */
function RateUnsetReceipts({
  receiptsByDate,
}: {
  receiptsByDate: { date: string; tasks: TaskReceipt[] }[];
}) {
  return (
    <div className="flex flex-col gap-3">
      <StatusIndicator
        status="warning"
        label="No rate is set for this employee, so pay is not computed for this period. Set a rate in Team settings."
      />
      {receiptsByDate.length === 0 ? (
        <p className="rounded-card border border-subtle bg-surface px-3 py-4 text-body text-tertiary">
          No task entries logged in this period.
        </p>
      ) : (
        receiptsByDate.map((group) => (
          <div key={group.date} className="rounded-card border border-subtle bg-surface">
            <div className="border-b border-subtle px-3 py-2 text-body font-semibold text-primary">
              {formatWorkDate(group.date)}
            </div>
            <TaskReceiptList tasks={group.tasks} />
          </div>
        ))
      )}
    </div>
  );
}
