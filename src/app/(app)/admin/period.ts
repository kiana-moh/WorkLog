/*
 * Period resolution for the admin dashboard. The reporting period is URL-driven
 * (?start=YYYY-MM-DD&end=YYYY-MM-DD) so every view is bookmarkable and
 * shareable; when the params are missing or malformed it defaults to the
 * calendar month containing "today" (in APP_TIMEZONE, passed in by the page).
 *
 * Pure string/date arithmetic — no env, no Prisma. Days are stepped in UTC,
 * which is exact for YYYY-MM-DD calendar math.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface Period {
  start: string;
  end: string;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function lastDayOfMonth(year: number, month1: number): string {
  // Day 0 of the next month is the last day of this one.
  const d = new Date(Date.UTC(year, month1, 0)).getUTCDate();
  return `${year}-${pad(month1)}-${pad(d)}`;
}

/** The calendar month containing `today` (YYYY-MM-DD), as a full-month period. */
export function currentMonth(today: string): Period {
  const [year, month] = today.split("-").map(Number);
  return { start: `${year}-${pad(month)}-01`, end: lastDayOfMonth(year, month) };
}

/**
 * Resolves the period from raw search params, falling back to the current
 * month. Both dates must be well-formed and ordered (end >= start) to be
 * honoured; otherwise the whole period defaults, so a half-typed URL never
 * yields a nonsensical range.
 */
export function resolvePeriod(
  params: { start?: string; end?: string },
  today: string,
): Period {
  const start = params.start && DATE_RE.test(params.start) ? params.start : null;
  const end = params.end && DATE_RE.test(params.end) ? params.end : null;
  if (start && end && end >= start) {
    return { start, end };
  }
  return currentMonth(today);
}

/** The full calendar month `delta` months from the period's start month. */
export function shiftMonth(period: Period, delta: number): Period {
  const [year, month] = period.start.split("-").map(Number);
  const base = new Date(Date.UTC(year, month - 1 + delta, 1));
  const y = base.getUTCFullYear();
  const m = base.getUTCMonth() + 1;
  return { start: `${y}-${pad(m)}-01`, end: lastDayOfMonth(y, m) };
}

/** "/admin" with the period encoded, for links. */
export function periodHref(base: string, period: Period): string {
  return `${base}?start=${period.start}&end=${period.end}`;
}

const LABEL_FMT = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});
const LABEL_FMT_YEAR = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});

/** "Jun 1 – Jun 30, 2026" — a literal statement of the range. */
export function formatPeriodLabel(period: Period): string {
  const start = new Date(`${period.start}T12:00:00.000Z`);
  const end = new Date(`${period.end}T12:00:00.000Z`);
  return `${LABEL_FMT.format(start)} – ${LABEL_FMT_YEAR.format(end)}`;
}
