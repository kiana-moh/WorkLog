import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

/*
 * Calendar geometry — pure functions mapping between time instants and vertical
 * pixel positions in a day column. No React, no framework. Step 13's
 * drag-to-edit builds directly on offsetPxToTime, so correctness here is
 * load-bearing and unit-tested in isolation.
 *
 * DST: a day is not assumed to be 24 hours. All offsets and heights derive from
 * ACTUAL ELAPSED TIME between UTC instants (getTime() milliseconds), so the
 * spring-forward day is 23 hours and the fall-back day is 25. dayColumnsFor
 * reports each day's true length; timeToOffsetPx therefore places, e.g., a
 * 14:00 block at its real elapsed offset from local midnight (13h on the
 * spring-forward day, since 02:00–02:59 does not exist), and durationToHeightPx
 * gives a true-elapsed height. A naive 24×pxPerHour assumption would misplace
 * everything after a transition.
 */

export const DEFAULT_PX_PER_HOUR = 48;
export const SNAP_MINUTES = 15;
export const VISIBLE_START_HOUR = 6;
export const VISIBLE_END_HOUR = 22;

/**
 * Minimum block height in px. At 48px/hour a 5-minute interval is 4px — too
 * small to see or click — so blocks are clamped to this height regardless of
 * duration. The stored duration is unaffected; this is presentation only.
 */
export const MIN_BLOCK_HEIGHT_PX = 14;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  return new Date(d.getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

function mondayOf(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  const daysSinceMonday = (d.getUTCDay() + 6) % 7; // getUTCDay: 0=Sun..6=Sat
  return addDays(dateStr, -daysSinceMonday);
}

/** The UTC instant of local midnight (00:00) on `dateStr` in `timeZone`. */
function zonedMidnight(dateStr: string, timeZone: string): Date {
  return fromZonedTime(`${dateStr}T00:00:00`, timeZone);
}

export interface WeekBounds {
  /** Monday 00:00 (local) as a UTC instant. */
  start: Date;
  /** Sunday 23:59:59.999 (local) as a UTC instant. */
  end: Date;
}

/** The Monday-start week (in `timeZone`) containing `anchorDate`. */
export function weekBoundsFor(anchorDate: Date, timeZone: string): WeekBounds {
  const anchorDay = formatInTimeZone(anchorDate, timeZone, "yyyy-MM-dd");
  const monday = mondayOf(anchorDay);
  const start = zonedMidnight(monday, timeZone);
  const nextMonday = zonedMidnight(addDays(monday, 7), timeZone);
  return { start, end: new Date(nextMonday.getTime() - 1) };
}

/** Vertical pixel offset of `instant` within its day column (elapsed-based). */
export function timeToOffsetPx(instant: Date, dayStart: Date, pxPerHour: number): number {
  return ((instant.getTime() - dayStart.getTime()) / HOUR_MS) * pxPerHour;
}

/** Block height for a duration, clamped to MIN_BLOCK_HEIGHT_PX. */
export function durationToHeightPx(minutes: number, pxPerHour: number): number {
  return Math.max(MIN_BLOCK_HEIGHT_PX, (minutes / 60) * pxPerHour);
}

/**
 * Inverse of timeToOffsetPx: the instant at pixel offset `px`, snapped to the
 * nearest `snapMinutes`. This is the function Step 13's drag depends on.
 */
export function offsetPxToTime(
  px: number,
  dayStart: Date,
  pxPerHour: number,
  snapMinutes: number,
): Date {
  const rawMinutes = (px / pxPerHour) * 60;
  const snapped = Math.round(rawMinutes / snapMinutes) * snapMinutes;
  return new Date(dayStart.getTime() + snapped * 60_000);
}

export interface DayColumn {
  /** YYYY-MM-DD (local calendar date). */
  date: string;
  /** Local midnight (00:00) as a UTC instant. */
  start: Date;
  /** Next local midnight as a UTC instant. */
  end: Date;
  /** Actual length in hours: 23 (spring forward), 24, or 25 (fall back). */
  hours: number;
}

/** The seven day columns (Mon–Sun) for the week starting at `weekStart`. */
export function dayColumnsFor(weekStart: Date, timeZone: string): DayColumn[] {
  const monday = formatInTimeZone(weekStart, timeZone, "yyyy-MM-dd");
  const columns: DayColumn[] = [];
  for (let i = 0; i < 7; i += 1) {
    const date = addDays(monday, i);
    const start = zonedMidnight(date, timeZone);
    const end = zonedMidnight(addDays(date, 1), timeZone);
    columns.push({ date, start, end, hours: (end.getTime() - start.getTime()) / HOUR_MS });
  }
  return columns;
}

export interface BlockSegment {
  dayIndex: number;
  topPx: number;
  heightPx: number;
}

/**
 * Splits a [start, end] range into per-day-column segments (clipped to each
 * column), so a session or interval that spans midnight renders as one piece in
 * each day it touches. Positions and heights are elapsed-based (DST-correct).
 */
export function segmentsForRange(
  start: Date,
  end: Date,
  columns: DayColumn[],
  pxPerHour: number,
): BlockSegment[] {
  const segments: BlockSegment[] = [];
  for (let i = 0; i < columns.length; i += 1) {
    const col = columns[i];
    const segStart = Math.max(start.getTime(), col.start.getTime());
    const segEnd = Math.min(end.getTime(), col.end.getTime());
    if (segEnd <= segStart) continue;
    segments.push({
      dayIndex: i,
      topPx: timeToOffsetPx(new Date(segStart), col.start, pxPerHour),
      heightPx: durationToHeightPx((segEnd - segStart) / 60_000, pxPerHour),
    });
  }
  return segments;
}
