import { formatInTimeZone } from "date-fns-tz";

/**
 * Time primitives. All stored timestamps are UTC instants; anything involving
 * calendar days (overtime grouping, reports) is computed in an explicit IANA
 * time zone passed by the caller (the app uses env.APP_TIMEZONE). These
 * functions are pure and framework-free on purpose — no env or Prisma imports.
 */

function assertValidDate(value: Date, name: string, fn: string): void {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new Error(`${fn}: ${name} must be a valid Date (got ${String(value)})`);
  }
}

/**
 * Whole minutes elapsed between two instants, floored (partial trailing
 * minutes are dropped). Durations are true elapsed time between UTC instants,
 * so DST transitions cannot stretch or shrink them.
 */
export function durationMinutes(start: Date, end: Date): number {
  assertValidDate(start, "start", "durationMinutes");
  assertValidDate(end, "end", "durationMinutes");
  const elapsedMs = end.getTime() - start.getTime();
  if (elapsedMs <= 0) {
    throw new Error(
      `durationMinutes: end (${end.toISOString()}) must be after start (${start.toISOString()})`,
    );
  }
  return Math.floor(elapsedMs / 60_000);
}

/**
 * The calendar date (YYYY-MM-DD) that `instant` falls on in `timeZone`. This
 * — not the UTC date — is what groups work into "days" for overtime: 03:00
 * UTC on Jan 2 is still Jan 1 in Toronto.
 */
export function workDateFor(instant: Date, timeZone: string): string {
  assertValidDate(instant, "instant", "workDateFor");
  return formatInTimeZone(instant, timeZone, "yyyy-MM-dd");
}

/**
 * The calendar date (YYYY-MM-DD) immediately before `dateStr`. Pure calendar
 * arithmetic on the date parts, so it is correct across month/year boundaries
 * and unaffected by DST (it never touches wall-clock time). Used by the nightly
 * overtime job to target "yesterday" — the just-completed workday.
 */
export function previousDate(dateStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    throw new Error(`previousDate: expected YYYY-MM-DD (got ${dateStr})`);
  }
  const [, y, m, d] = match.map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

/**
 * Splits a day's total minutes into regular time (up to `thresholdMinutes`,
 * default 8 h) and overtime (everything above it).
 */
export function splitRegularAndOvertimeMinutes(
  totalMinutes: number,
  thresholdMinutes = 480,
): { regular: number; overtime: number } {
  if (!Number.isInteger(totalMinutes) || totalMinutes < 0) {
    throw new Error(
      `splitRegularAndOvertimeMinutes: totalMinutes must be a non-negative integer (got ${totalMinutes})`,
    );
  }
  if (!Number.isInteger(thresholdMinutes) || thresholdMinutes < 0) {
    throw new Error(
      `splitRegularAndOvertimeMinutes: thresholdMinutes must be a non-negative integer (got ${thresholdMinutes})`,
    );
  }
  const regular = Math.min(totalMinutes, thresholdMinutes);
  return { regular, overtime: totalMinutes - regular };
}
