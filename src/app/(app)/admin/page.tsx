import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { env } from "@/lib/env";
import { resolvePayPeriod, toPaySchedule } from "@/lib/payPeriodResolve";
import { payScheduleService, reportService } from "@/lib/services";
import { workDateFor } from "@/lib/time";
import { ChartFrame } from "./charts/ChartFrame";
import { HoursPerEmployeeChart } from "./charts/HoursPerEmployeeChart";
import { SpendPerDayChart } from "./charts/SpendPerDayChart";
import { SpendPerIssueChart } from "./charts/SpendPerIssueChart";
import {
  HoursPerEmployeeTable,
  SpendPerDayTable,
  SpendPerIssueTable,
} from "./charts/tables";
import { PeriodBar } from "./PeriodBar";
import { periodHref } from "./period";
import { TeamTable } from "./TeamTable";

// Admin dashboard reads live payroll data per request; never statically cached.
export const dynamic = "force-dynamic";

export default async function AdminOverviewPage({
  searchParams,
}: {
  searchParams: { start?: string; end?: string };
}) {
  const tz = env.APP_TIMEZONE;
  const today = workDateFor(new Date(), tz);
  const schedule = await payScheduleService.getSchedule();
  const period = resolvePayPeriod(searchParams, today, schedule);
  const periodQuery = periodHref("", period); // "?start=…&end=…"

  const dashboard = await reportService.getTeamDashboard(period.start, period.reportEnd);

  const spendPerDayEmpty = dashboard.spendPerDay.every((d) => d.cents === 0);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Team overview"
        description="Payroll and status for the selected period. Amounts are payable pay computed from clocked session time; hours are clocked time."
      />

      <PeriodBar
        basePath="/admin"
        period={period}
        today={today}
        schedule={toPaySchedule(schedule)}
        payday={period.payday}
      />

      {dashboard.team.length === 0 ? (
        <div className="rounded-card border border-subtle bg-surface">
          <EmptyState description="No active employees." />
        </div>
      ) : (
        <TeamTable rows={dashboard.team} totals={dashboard.totals} periodQuery={periodQuery} />
      )}

      <div className="flex flex-col gap-4">
        <h2 className="text-heading font-semibold text-primary">Spend</h2>

        <ChartFrame
          title="Spend per day"
          caption="Payable spend for each day of the period. Rate-unset employees contribute no spend."
          isEmpty={spendPerDayEmpty}
          table={<SpendPerDayTable data={dashboard.spendPerDay} />}
        >
          <SpendPerDayChart data={dashboard.spendPerDay} />
        </ChartFrame>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ChartFrame
            title="Spend per GitHub issue"
            caption="Payable pay attributed to issues by logged time (top ten). Other sums the rest; Untracked (free-text) is pay not logged to an issue. Bars reconcile to total payable."
            isEmpty={dashboard.spendPerIssue.bars.length === 0}
            table={<SpendPerIssueTable data={dashboard.spendPerIssue.bars} />}
          >
            <SpendPerIssueChart data={dashboard.spendPerIssue.bars} />
          </ChartFrame>

          <ChartFrame
            title="Hours per employee"
            caption="Clocked hours per employee for the period, regular and overtime."
            isEmpty={dashboard.hoursPerEmployee.length === 0}
            table={<HoursPerEmployeeTable data={dashboard.hoursPerEmployee} />}
          >
            <HoursPerEmployeeChart data={dashboard.hoursPerEmployee} />
          </ChartFrame>
        </div>
      </div>
    </div>
  );
}
