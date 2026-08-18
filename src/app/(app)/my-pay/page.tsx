import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusIndicator } from "@/components/ui/StatusIndicator";
import { getCurrentUser } from "@/lib/auth/guard";
import { env } from "@/lib/env";
import { centsToDollars } from "@/lib/money";
import { toPaySchedule } from "@/lib/payPeriodResolve";
import { myPayService, payScheduleService } from "@/lib/services";
import { workDateFor } from "@/lib/time";
import { formatPeriodLabel } from "../admin/period";
import { PeriodBar } from "../admin/PeriodBar";

// Self-scoped employee pay view. Reads the SESSION user's own pay only.
export const dynamic = "force-dynamic";

function formatHours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export default async function MyPayPage({
  searchParams,
}: {
  searchParams: { start?: string; end?: string };
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/signin");
  }

  const [scheduleRecord, result] = await Promise.all([
    payScheduleService.getSchedule(),
    myPayService.getMyCurrentPeriodPay(user.id, searchParams),
  ]);
  const { period, pay, nextPayday } = result;
  const today = workDateFor(new Date(), env.APP_TIMEZONE);
  const totalMinutes = pay.totalRegularMinutes + pay.totalOvertimeMinutes;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="My pay"
        description="What you've earned this pay period, and when you'll be paid."
      />

      <PeriodBar
        basePath="/my-pay"
        period={period}
        today={today}
        schedule={toPaySchedule(scheduleRecord)}
        payday={nextPayday}
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Metric label="Pay period">{formatPeriodLabel(period)}</Metric>
        <Metric label="Next payday">{nextPayday ?? <Muted>Not scheduled</Muted>}</Metric>
        <Metric label="Earned this period">
          {pay.rateSet ? (
            <span className="font-semibold">{pay.totalPayableDisplay}</span>
          ) : (
            <Muted>Rate not set</Muted>
          )}
        </Metric>
        <Metric label="Hours">{formatHours(totalMinutes)}</Metric>
      </div>

      {pay.rateSet ? (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Metric label="Regular pay">{centsToDollars(pay.regularCents)}</Metric>
            <Metric label="Overtime pay (approved)">
              {centsToDollars(pay.payableOvertimeCents)}
            </Metric>
            <Metric label="Overtime hours">{formatHours(pay.totalOvertimeMinutes)}</Metric>
          </div>
          {pay.unapprovedOvertimeCents > 0 && (
            <StatusIndicator
              status="warning"
              label={`${centsToDollars(pay.unapprovedOvertimeCents)} of overtime is awaiting admin approval and is not yet included in your total.`}
            />
          )}
          {pay.excludedOpenSessionCount > 0 && (
            <p className="text-caption text-tertiary">
              {pay.excludedOpenSessionCount} open{" "}
              {pay.excludedOpenSessionCount === 1 ? "session is" : "sessions are"} excluded — your
              total omits work in progress.
            </p>
          )}
        </div>
      ) : (
        <StatusIndicator
          status="info"
          label="Your hourly rate hasn't been set yet, so pay isn't computed. Your hours above are still tracked; ask an admin to set your rate."
        />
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
