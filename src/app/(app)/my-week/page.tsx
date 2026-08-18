import { formatInTimeZone } from "date-fns-tz";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  CalendarLtr20Regular,
  ChevronLeft20Regular,
  ChevronRight20Regular,
} from "@fluentui/react-icons";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { getCurrentUser } from "@/lib/auth/guard";
import {
  DEFAULT_PX_PER_HOUR,
  dayColumnsFor,
  segmentsForRange,
  timeToOffsetPx,
  weekBoundsFor,
} from "@/lib/calendar/geometry";
import { env } from "@/lib/env";
import { timesheetService } from "@/lib/services";
import type { TaskView } from "@/lib/services/timesheet.service";
import { durationMinutes, workDateFor } from "@/lib/time";
import { formatMinutes } from "./format";
import type { BandVM, BlockVM, ColumnVM, SessionVM, WeekVM } from "./types";
import { WeekGrid } from "./WeekGrid";

const WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

function shiftDate(dateStr: string, deltaDays: number): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  return new Date(d.getTime() + deltaDays * DAY_MS).toISOString().slice(0, 10);
}

const NAV_LINK =
  "inline-flex h-control items-center gap-2 rounded border border-default bg-surface px-3 text-body text-primary hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

/*
 * Employee "My week" — read-only weekly grid. Server component: the week is
 * URL-driven (?week=YYYY-MM-DD) so it is bookmarkable and rendered with no
 * client fetch on first paint. Sessions and intervals are fetched server-side
 * via the timesheet service, scoped to the signed-in user's own id.
 */
export default async function MyWeekPage({
  searchParams,
}: {
  searchParams: { week?: string };
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/signin");
  }

  const tz = env.APP_TIMEZONE;
  const now = new Date();
  const todayStr = workDateFor(now, tz);
  const weekParam = searchParams.week && WEEK_RE.test(searchParams.week) ? searchParams.week : todayStr;

  const anchor = new Date(`${weekParam}T12:00:00.000Z`);
  const bounds = weekBoundsFor(anchor, tz);
  const columns = dayColumnsFor(bounds.start, tz);
  const endExclusive = new Date(bounds.end.getTime() + 1);
  const pxPerHour = DEFAULT_PX_PER_HOUR;

  const entries = await timesheetService.getWeekEntries(user.id, bounds.start, endExclusive);

  // Per-day clocked totals (session clock-in→clock-out, attributed to the
  // start day). "Over 8 hours" and the header figure both use clocked time.
  const clockedByDay = new Map<string, number>();
  for (const s of entries.sessions) {
    const end = s.clockOut ?? now;
    const minutes = end.getTime() > s.clockIn.getTime() ? durationMinutes(s.clockIn, end) : 0;
    const day = workDateFor(s.clockIn, tz);
    clockedByDay.set(day, (clockedByDay.get(day) ?? 0) + minutes);
  }

  // Sessions attributed to each day by their clock-in, for the per-day In–Out
  // display + edit target in the column header.
  const sessionsByDay = new Map<string, SessionVM[]>();
  for (const s of entries.sessions) {
    const day = workDateFor(s.clockIn, tz);
    const list = sessionsByDay.get(day) ?? [];
    list.push({
      id: s.id,
      inLabel: formatInTimeZone(s.clockIn, tz, "HH:mm"),
      outLabel: s.clockOut ? formatInTimeZone(s.clockOut, tz, "HH:mm") : null,
      clockInIso: s.clockIn.toISOString(),
      clockOutIso: s.clockOut ? s.clockOut.toISOString() : null,
      editable: s.clockOut !== null,
    });
    sessionsByDay.set(day, list);
  }

  const columnVMs: ColumnVM[] = columns.map((col, i) => {
    const clockedMinutes = clockedByDay.get(col.date) ?? 0;
    return {
      dayIndex: i,
      dayName: formatInTimeZone(col.start, tz, "EEE"),
      dateLabel: formatInTimeZone(col.start, tz, "MMM d"),
      date: col.date,
      clockedMinutes,
      over8h: clockedMinutes > env.OVERTIME_THRESHOLD_MINUTES,
      isToday: col.date === todayStr,
      dayStartIso: col.start.toISOString(),
      sessions: (sessionsByDay.get(col.date) ?? []).sort((a, b) =>
        a.clockInIso.localeCompare(b.clockInIso),
      ),
    };
  });

  // Session bands (clocked background). Each segment carries its session so a
  // click can edit the whole session's clock-in/out (closed sessions only).
  const bands: BandVM[] = entries.sessions.flatMap((s) =>
    segmentsForRange(s.clockIn, s.clockOut ?? now, columns, pxPerHour).map((seg) => ({
      dayIndex: seg.dayIndex,
      topPx: seg.topPx,
      heightPx: seg.heightPx,
      sessionId: s.id,
      clockInIso: s.clockIn.toISOString(),
      clockOutIso: s.clockOut ? s.clockOut.toISOString() : null,
      editable: s.clockOut !== null,
    })),
  );

  // Task blocks (solid), split at midnight; each fragment carries the interval.
  const blockFrom = (
    id: string,
    startedAt: Date,
    endedAt: Date,
    task: TaskView,
    endedAtIsManual: boolean,
    running: boolean,
  ): BlockVM[] => {
    const segs = segmentsForRange(startedAt, endedAt, columns, pxPerHour);
    // Only a completed interval that stays within one day is editable here; a
    // running one is finished on Today, and a midnight-spanning one has no
    // single-day time inputs to edit.
    const editable = !running && segs.length === 1;
    return segs.map((seg) => ({
      key: `${id}-${seg.dayIndex}`,
      id,
      dayIndex: seg.dayIndex,
      topPx: seg.topPx,
      heightPx: seg.heightPx,
      task,
      startLabel: formatInTimeZone(startedAt, tz, "HH:mm"),
      finishLabel: running ? "In progress" : formatInTimeZone(endedAt, tz, "HH:mm"),
      durationMinutes: durationMinutes(startedAt, endedAt),
      endedAtIsManual,
      running,
      startedAtIso: startedAt.toISOString(),
      endedAtIso: endedAt.toISOString(),
      editable,
    }));
  };

  const blocks: BlockVM[] = [
    ...entries.intervals.flatMap((it) =>
      blockFrom(it.id, it.startedAt, it.endedAt, it.task, it.endedAtIsManual, false),
    ),
    ...(entries.running && now.getTime() > entries.running.startedAt.getTime()
      ? blockFrom(entries.running.id, entries.running.startedAt, now, entries.running.task, false, true)
      : []),
  ];

  const todayDayIndex = columnVMs.find((c) => c.isToday)?.dayIndex ?? null;
  const weekVM: WeekVM = {
    weekLabel: `${formatInTimeZone(columns[0].start, tz, "MMM d")} – ${formatInTimeZone(columns[6].start, tz, "MMM d, yyyy")}`,
    timeZone: tz,
    weekClockedMinutes: [...clockedByDay.values()].reduce((a, b) => a + b, 0),
    prevWeek: shiftDate(columns[0].date, -7),
    nextWeek: shiftDate(columns[0].date, 7),
    pxPerHour,
    gridHours: Math.max(...columns.map((c) => c.hours)),
    earliestTopPx: blocks.length > 0 ? Math.min(...blocks.map((b) => b.topPx)) : null,
    columns: columnVMs,
    bands,
    blocks,
    nowTopPx:
      todayDayIndex !== null
        ? timeToOffsetPx(now, columns[todayDayIndex].start, pxPerHour)
        : null,
    todayDayIndex,
  };

  const hasData = entries.sessions.length > 0 || entries.intervals.length > 0;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="My week"
        description={`Times are shown in ${tz}. Clocked time is attributed to the day a session started.`}
      />

      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/my-week?week=${weekVM.prevWeek}`} className={NAV_LINK} aria-label="Previous week">
          <ChevronLeft20Regular aria-hidden />
          Previous
        </Link>
        <Link href="/my-week" className={NAV_LINK}>
          <CalendarLtr20Regular aria-hidden />
          This week
        </Link>
        <Link href={`/my-week?week=${weekVM.nextWeek}`} className={NAV_LINK} aria-label="Next week">
          Next
          <ChevronRight20Regular aria-hidden />
        </Link>
        <div className="ml-1">
          <span className="text-body text-primary">{weekVM.weekLabel}</span>
          <span className="ml-3 text-body text-tertiary">
            Clocked {formatMinutes(weekVM.weekClockedMinutes)}
          </span>
        </div>
      </div>

      {hasData ? (
        <WeekGrid vm={weekVM} />
      ) : (
        <div className="rounded-card border border-subtle bg-surface">
          <EmptyState description="No work logged this week." />
        </div>
      )}
    </div>
  );
}
