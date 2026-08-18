import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { describe, expect, it } from "vitest";
import {
  dayColumnsFor,
  durationToHeightPx,
  offsetPxToTime,
  segmentsForRange,
  timeToOffsetPx,
  weekBoundsFor,
} from "./geometry";

const TZ = "America/Toronto";
const PPH = 48;

/** Columns for the week containing `anchorLocal` (a "YYYY-MM-DDTHH:mm:ss"). */
function columnsForWeek(anchorLocal: string) {
  return dayColumnsFor(weekBoundsFor(fromZonedTime(anchorLocal, TZ), TZ).start, TZ);
}

describe("weekBoundsFor", () => {
  it("returns Monday 00:00 and Sunday 23:59:59.999 in the zone", () => {
    // A Wednesday in a normal (non-DST) week.
    const { start, end } = weekBoundsFor(fromZonedTime("2026-06-03T09:00:00", TZ), TZ);
    expect(formatInTimeZone(start, TZ, "yyyy-MM-dd HH:mm:ss")).toBe("2026-06-01 00:00:00");
    expect(formatInTimeZone(end, TZ, "yyyy-MM-dd HH:mm:ss.SSS")).toBe(
      "2026-06-07 23:59:59.999",
    );
  });
});

describe("dayColumnsFor", () => {
  it("returns seven 24-hour Mon–Sun columns for a normal week", () => {
    const cols = columnsForWeek("2026-06-03T12:00:00");
    expect(cols.map((c) => c.date)).toEqual([
      "2026-06-01",
      "2026-06-02",
      "2026-06-03",
      "2026-06-04",
      "2026-06-05",
      "2026-06-06",
      "2026-06-07",
    ]);
    expect(cols.every((c) => c.hours === 24)).toBe(true);
  });
});

describe("timeToOffsetPx / durationToHeightPx", () => {
  it("offsets by elapsed hours from the day start", () => {
    const cols = columnsForWeek("2026-06-03T12:00:00");
    const at0930 = fromZonedTime("2026-06-01T09:30:00", TZ);
    expect(timeToOffsetPx(at0930, cols[0].start, PPH)).toBe(9.5 * PPH);
  });

  it("scales height by duration and clamps tiny blocks to the minimum", () => {
    expect(durationToHeightPx(60, PPH)).toBe(48);
    expect(durationToHeightPx(30, PPH)).toBe(24);
    expect(durationToHeightPx(5, PPH)).toBe(14); // 5 min = 4px → clamped to MIN
  });
});

describe("offsetPxToTime", () => {
  it("round-trips: timeToOffsetPx → offsetPxToTime returns the snapped original", () => {
    const cols = columnsForWeek("2026-06-03T12:00:00");
    const dayStart = cols[0].start;

    // A 15-minute-aligned instant round-trips exactly.
    const aligned = fromZonedTime("2026-06-01T09:45:00", TZ);
    const px = timeToOffsetPx(aligned, dayStart, PPH);
    expect(offsetPxToTime(px, dayStart, PPH, 15).getTime()).toBe(aligned.getTime());

    // An off-grid instant round-trips to the nearest 15 minutes (09:52 → 09:45).
    const offGrid = fromZonedTime("2026-06-01T09:52:00", TZ);
    const pxOff = timeToOffsetPx(offGrid, dayStart, PPH);
    expect(formatInTimeZone(offsetPxToTime(pxOff, dayStart, PPH, 15), TZ, "HH:mm")).toBe(
      "09:45",
    );
  });

  it("snaps to the nearest 15 minutes at boundaries (round half up)", () => {
    const cols = columnsForWeek("2026-06-03T12:00:00");
    const dayStart = cols[0].start;
    const localAt = (minutes: number) =>
      formatInTimeZone(offsetPxToTime((minutes / 60) * PPH, dayStart, PPH, 15), TZ, "HH:mm");

    expect(localAt(7)).toBe("00:00"); // 7 < 7.5 → 0
    expect(localAt(7.5)).toBe("00:15"); // exactly half → up
    expect(localAt(8)).toBe("00:15"); // 8 ≥ 7.5 → 15
    expect(localAt(22)).toBe("00:15"); // 22 < 22.5 → 15
    expect(localAt(23)).toBe("00:30"); // 23 ≥ 22.5 → 30
  });
});

describe("DST", () => {
  it("spring-forward day is 23 hours and offsets use true elapsed time", () => {
    // Spring forward 2026: Sunday 2026-03-08, 02:00 → 03:00.
    const cols = columnsForWeek("2026-03-08T12:00:00");
    const sunday = cols[6];
    expect(sunday.date).toBe("2026-03-08");
    expect(sunday.hours).toBe(23);
    expect(cols[0].hours).toBe(24); // Monday is normal

    // 14:00 local on the 23-hour day is 13h elapsed from local midnight
    // (02:00–02:59 does not exist), so it sits at 13×pph — the block still
    // aligns to the 14:00 gridline because gridlines derive the same way.
    const fourteenDst = fromZonedTime("2026-03-08T14:00:00", TZ);
    expect(timeToOffsetPx(fourteenDst, sunday.start, PPH)).toBe(13 * PPH);

    // The same wall-clock time on a normal day is 14h elapsed.
    const fourteenNormal = fromZonedTime("2026-03-02T14:00:00", TZ);
    expect(timeToOffsetPx(fourteenNormal, cols[0].start, PPH)).toBe(14 * PPH);
  });

  it("fall-back day is 25 hours", () => {
    // Fall back 2026: Sunday 2026-11-01, 02:00 → 01:00.
    const cols = columnsForWeek("2026-11-01T12:00:00");
    expect(cols[6].date).toBe("2026-11-01");
    expect(cols[6].hours).toBe(25);
  });
});

describe("segmentsForRange", () => {
  it("splits a midnight-spanning range into one segment per day", () => {
    const cols = columnsForWeek("2026-06-03T12:00:00");
    const start = fromZonedTime("2026-06-01T23:00:00", TZ); // Monday 23:00
    const end = fromZonedTime("2026-06-02T01:00:00", TZ); // Tuesday 01:00

    const segs = segmentsForRange(start, end, cols, PPH);
    expect(segs.map((s) => s.dayIndex)).toEqual([0, 1]);
    expect(segs[0].topPx).toBe(23 * PPH); // Monday, starts at 23:00
    expect(segs[1].topPx).toBe(0); // Tuesday, starts at 00:00
    expect(segs[1].heightPx).toBe(PPH); // one hour on Tuesday
  });
});
