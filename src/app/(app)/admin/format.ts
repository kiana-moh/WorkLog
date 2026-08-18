/*
 * Display formatting for the admin surfaces. Money is never formatted here —
 * every dollar figure arrives pre-formatted from the reporting service (which
 * uses the tested centsToDollars). These helpers only shape minutes and dates.
 */

/** Compact duration from whole minutes: "0m", "45m", or "6h 05m". */
export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h === 0 ? `${m}m` : `${h}h ${String(m).padStart(2, "0")}m`;
}

/** Decimal hours for chart axes/tooltips: 90 → "1.5". */
export function minutesToDecimalHours(minutes: number): number {
  return Math.round((minutes / 60) * 100) / 100;
}

const DAY_FMT = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "short",
  month: "short",
  day: "numeric",
});

const DAY_SHORT_FMT = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "numeric",
  day: "numeric",
});

/** "Mon, Jun 1" for a YYYY-MM-DD workDate (rendered in UTC — it is a calendar
 *  date, not an instant, so no timezone conversion applies). */
export function formatWorkDate(workDate: string): string {
  return DAY_FMT.format(new Date(`${workDate}T12:00:00.000Z`));
}

/** "6/1" — compact date for dense chart axes. */
export function formatWorkDateShort(workDate: string): string {
  return DAY_SHORT_FMT.format(new Date(`${workDate}T12:00:00.000Z`));
}
