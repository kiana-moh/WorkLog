/*
 * Server-side bridge between the persisted PaySchedule and the URL-driven period
 * contract the admin surfaces already speak. Pure: no env, no Prisma.
 *
 *  - An explicit ?start&end override always wins (bookmark contract preserved).
 *  - Otherwise the schedule's current pay period (containing "today") is used.
 *  - With no schedule configured, it falls back to the current calendar month,
 *    so an un-set-up install still shows something sensible.
 *
 * `reportEnd` is the query upper bound clamped to "today" so an in-progress
 * period reports up to today (no empty trailing future days); `end`/`payday`
 * are the full period for labels.
 */
import { type PaySchedule, periodContaining } from "@/lib/payPeriod";
import type { PayScheduleRecord } from "@/lib/services/ports";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface ResolvedPeriod {
  start: string;
  /** Full period end (equals `payday` when schedule-driven). */
  end: string;
  /** The payday, when schedule-driven; null for a custom range or month fallback. */
  payday: string | null;
  /** min(end, today) — the report query's upper bound. */
  reportEnd: string;
}

/** Narrow a persisted record to the pure payPeriod union, or null if unusable. */
export function toPaySchedule(record: PayScheduleRecord | null): PaySchedule | null {
  if (!record) return null;
  if (record.frequency === "BIWEEKLY" && record.anchorPayday) {
    return { frequency: "BIWEEKLY", anchorPayday: record.anchorPayday };
  }
  if (record.frequency === "MONTHLY" && record.dayOfMonth != null) {
    return { frequency: "MONTHLY", dayOfMonth: record.dayOfMonth };
  }
  return null;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function currentMonth(today: string): { start: string; end: string } {
  const [y, m] = today.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start: `${y}-${pad(m)}-01`, end: `${y}-${pad(m)}-${pad(last)}` };
}

const minDate = (a: string, b: string): string => (a <= b ? a : b);

export function resolvePayPeriod(
  params: { start?: string; end?: string },
  today: string,
  schedule: PayScheduleRecord | null,
): ResolvedPeriod {
  const s = params.start && DATE_RE.test(params.start) ? params.start : null;
  const e = params.end && DATE_RE.test(params.end) ? params.end : null;
  if (s && e && e >= s) {
    // Explicit range: honour it as-is (may be a historical custom window).
    return { start: s, end: e, payday: null, reportEnd: e };
  }
  const sched = toPaySchedule(schedule);
  if (sched) {
    const period = periodContaining(sched, today);
    return {
      start: period.start,
      end: period.end,
      payday: period.payday,
      reportEnd: minDate(period.end, today),
    };
  }
  const m = currentMonth(today);
  return { start: m.start, end: m.end, payday: null, reportEnd: minDate(m.end, today) };
}
