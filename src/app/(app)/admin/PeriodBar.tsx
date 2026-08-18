import Link from "next/link";
import { ChevronLeft16Regular, ChevronRight16Regular } from "@fluentui/react-icons";
import {
  type PaySchedule,
  nextPeriod,
  periodContaining,
  previousPeriod,
} from "@/lib/payPeriod";
import {
  currentMonth,
  formatPeriodLabel,
  type Period,
  periodHref,
  shiftMonth,
} from "./period";
import { PeriodDateForm } from "./PeriodDateForm";

/*
 * The period selector shared by the admin surfaces. When a pay schedule is
 * configured it steps by PAY PERIOD (prev / current / next), labelled with the
 * payday; otherwise it falls back to month navigation. Either way the range is
 * URL-encoded (bookmarkable) and an explicit date form remains for ad-hoc
 * ranges. The active range is always stated literally.
 */
const NAV =
  "inline-flex h-control items-center gap-1 rounded border border-default bg-surface px-2.5 text-body text-primary hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

export function PeriodBar({
  basePath,
  period,
  today,
  schedule,
  payday,
}: {
  basePath: string;
  period: Period;
  today: string;
  /** When set, navigation steps by pay period instead of by month. */
  schedule?: PaySchedule | null;
  /** The payday for the shown period (schedule mode), for the label. */
  payday?: string | null;
}) {
  const label = (
    <span className="text-body text-secondary">
      Showing <span className="text-primary">{formatPeriodLabel(period)}</span>
      {payday && <span className="text-tertiary"> · pays {payday}</span>}
    </span>
  );

  if (schedule) {
    // Snap to the pay period containing the shown start, then step from there.
    const cur = periodContaining(schedule, period.start);
    const prev = previousPeriod(schedule, cur);
    const next = nextPeriod(schedule, cur);
    const current = periodContaining(schedule, today);
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="inline-flex items-center gap-1">
          <Link href={periodHref(basePath, prev)} aria-label="Previous pay period" className={NAV}>
            <ChevronLeft16Regular aria-hidden />
            Previous
          </Link>
          <Link href={periodHref(basePath, current)} className={NAV}>
            Current period
          </Link>
          <Link href={periodHref(basePath, next)} aria-label="Next pay period" className={NAV}>
            Next
            <ChevronRight16Regular aria-hidden />
          </Link>
        </div>
        <PeriodDateForm basePath={basePath} period={period} />
        {label}
      </div>
    );
  }

  // No schedule configured → month navigation (the original behaviour).
  const prev = shiftMonth(period, -1);
  const next = shiftMonth(period, 1);
  const thisMonth = currentMonth(today);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <div className="inline-flex items-center gap-1">
        <Link href={periodHref(basePath, prev)} aria-label="Previous month" className={NAV}>
          <ChevronLeft16Regular aria-hidden />
          Previous month
        </Link>
        <Link href={periodHref(basePath, thisMonth)} className={NAV}>
          This month
        </Link>
        <Link href={periodHref(basePath, next)} aria-label="Next month" className={NAV}>
          Next month
          <ChevronRight16Regular aria-hidden />
        </Link>
      </div>
      <PeriodDateForm basePath={basePath} period={period} />
      {label}
    </div>
  );
}
