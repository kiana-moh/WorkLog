/*
 * Pay-period math — the payroll-correctness core. Given a pay schedule and a
 * reference calendar day, it computes the pay period that day falls in and lets
 * callers step to adjacent periods. Everything is "pay-on-period-close": the
 * payday is the LAST day of the period it pays.
 *
 * Pure string/number arithmetic — no env, no Prisma, no wall-clock. Calendar
 * days are YYYY-MM-DD and stepped as UTC day-numbers, which is exact and
 * DST-immune (the same convention as admin/period.ts). "Today" is resolved
 * elsewhere via workDateFor(instant, APP_TIMEZONE) and passed in as a string.
 */

export type PaySchedule =
  | { frequency: "BIWEEKLY"; anchorPayday: string } // anchor payday, YYYY-MM-DD
  | { frequency: "MONTHLY"; dayOfMonth: number }; // 1..31, the payday-of-month

export interface PayPeriod {
  /** Inclusive first day of the period (YYYY-MM-DD, APP_TIMEZONE calendar day). */
  start: string;
  /** Inclusive last day of the period; equals `payday` (pay-on-close). */
  end: string;
  /** The day people are paid for this period — same as `end`. */
  payday: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const PERIOD_DAYS = 14;

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** YYYY-MM-DD → integer count of days since the Unix epoch (UTC). */
function toDayNum(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

/** Inverse of toDayNum. */
function fromDayNum(num: number): string {
  const dt = new Date(num * DAY_MS);
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/** Last calendar day (1..31) of a 1-based month. */
function lastDayOfMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

// --- Biweekly ---------------------------------------------------------------

/** The period ending on the anchor-aligned payday on/after `refDate`. */
function biweeklyContaining(anchorPayday: string, refDate: string): PayPeriod {
  const anchorNum = toDayNum(anchorPayday);
  const refNum = toDayNum(refDate);
  // Smallest k (may be negative for a future anchor) with anchor + 14k >= ref.
  const k = Math.ceil((refNum - anchorNum) / PERIOD_DAYS);
  const endNum = anchorNum + PERIOD_DAYS * k;
  return periodFromEndNum(endNum);
}

function periodFromEndNum(endNum: number): PayPeriod {
  const end = fromDayNum(endNum);
  return { start: fromDayNum(endNum - (PERIOD_DAYS - 1)), end, payday: end };
}

// --- Monthly (day-of-month, month-end clamped) ------------------------------

/** The payday day-number for a given 1-based month, clamped to the month end
 *  (so dayOfMonth=31 pays Feb 28/29, Apr 30, etc.). */
function monthlyPaydayNum(dayOfMonth: number, year: number, month1: number): number {
  const day = Math.min(dayOfMonth, lastDayOfMonth(year, month1));
  return Date.UTC(year, month1 - 1, day) / DAY_MS;
}

/** The period that CLOSES on the payday in (year, month1). */
function monthlyPeriodEndingIn(dayOfMonth: number, year: number, month1: number): PayPeriod {
  const endNum = monthlyPaydayNum(dayOfMonth, year, month1);
  // Start = day after the previous month's payday.
  const prev = new Date(Date.UTC(year, month1 - 2, 1));
  const prevPaydayNum = monthlyPaydayNum(dayOfMonth, prev.getUTCFullYear(), prev.getUTCMonth() + 1);
  const end = fromDayNum(endNum);
  return { start: fromDayNum(prevPaydayNum + 1), end, payday: end };
}

function monthlyContaining(dayOfMonth: number, refDate: string): PayPeriod {
  const [y, m] = refDate.split("-").map(Number);
  const refNum = toDayNum(refDate);
  const thisPaydayNum = monthlyPaydayNum(dayOfMonth, y, m);
  if (refNum <= thisPaydayNum) {
    return monthlyPeriodEndingIn(dayOfMonth, y, m);
  }
  const next = new Date(Date.UTC(y, m, 1)); // month index m == next month (1-based m)
  return monthlyPeriodEndingIn(dayOfMonth, next.getUTCFullYear(), next.getUTCMonth() + 1);
}

// --- Public API -------------------------------------------------------------

/** The pay period whose [start, end] contains `refDate` (YYYY-MM-DD). A date
 *  falling exactly on a payday belongs to the period that CLOSES that day. */
export function periodContaining(schedule: PaySchedule, refDate: string): PayPeriod {
  return schedule.frequency === "BIWEEKLY"
    ? biweeklyContaining(schedule.anchorPayday, refDate)
    : monthlyContaining(schedule.dayOfMonth, refDate);
}

/** The period immediately after `period`. */
export function nextPeriod(schedule: PaySchedule, period: PayPeriod): PayPeriod {
  if (schedule.frequency === "BIWEEKLY") {
    return periodFromEndNum(toDayNum(period.end) + PERIOD_DAYS);
  }
  const [y, m] = period.end.split("-").map(Number);
  const next = new Date(Date.UTC(y, m, 1)); // month after period.end's month
  return monthlyPeriodEndingIn(schedule.dayOfMonth, next.getUTCFullYear(), next.getUTCMonth() + 1);
}

/** The period immediately before `period`. */
export function previousPeriod(schedule: PaySchedule, period: PayPeriod): PayPeriod {
  if (schedule.frequency === "BIWEEKLY") {
    return periodFromEndNum(toDayNum(period.end) - PERIOD_DAYS);
  }
  const [y, m] = period.end.split("-").map(Number);
  const prev = new Date(Date.UTC(y, m - 2, 1)); // month before period.end's month
  return monthlyPeriodEndingIn(schedule.dayOfMonth, prev.getUTCFullYear(), prev.getUTCMonth() + 1);
}

/** A run of periods around the one containing `refDate`: `back` earlier periods,
 *  the current one, then `fwd` later ones — oldest first. For the period picker. */
export function recentPeriods(
  schedule: PaySchedule,
  refDate: string,
  back: number,
  fwd: number,
): PayPeriod[] {
  const current = periodContaining(schedule, refDate);
  const out: PayPeriod[] = [current];
  let p = current;
  for (let i = 0; i < back; i++) {
    p = previousPeriod(schedule, p);
    out.unshift(p);
  }
  p = current;
  for (let i = 0; i < fwd; i++) {
    p = nextPeriod(schedule, p);
    out.push(p);
  }
  return out;
}
