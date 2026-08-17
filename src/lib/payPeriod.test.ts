import { describe, expect, it } from "vitest";
import {
  type PaySchedule,
  type PayPeriod,
  nextPeriod,
  periodContaining,
  previousPeriod,
  recentPeriods,
} from "./payPeriod";

const DAY_MS = 24 * 60 * 60 * 1000;
function dayAfter(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d) + DAY_MS);
  return dt.toISOString().slice(0, 10);
}
function p(start: string, end: string): PayPeriod {
  return { start, end, payday: end };
}

describe("periodContaining — biweekly (14-day, pay-on-close)", () => {
  const sched: PaySchedule = { frequency: "BIWEEKLY", anchorPayday: "2026-08-21" };

  it.each([
    ["2026-08-17", p("2026-08-08", "2026-08-21")], // inside, pays Aug 21
    ["2026-08-21", p("2026-08-08", "2026-08-21")], // ON payday → the closing period
    ["2026-08-22", p("2026-08-22", "2026-09-04")], // day after → next period
    ["2026-09-04", p("2026-08-22", "2026-09-04")], // next payday boundary
    ["2026-08-01", p("2026-07-25", "2026-08-07")], // before the anchor (negative k)
  ])("ref %s → %o", (ref, expected) => {
    expect(periodContaining(sched, ref as string)).toEqual(expected);
  });
});

describe("periodContaining — monthly (day-of-month, month-end clamped)", () => {
  it("mid-month day, ref before/on/after payday", () => {
    const s: PaySchedule = { frequency: "MONTHLY", dayOfMonth: 15 };
    expect(periodContaining(s, "2026-08-10")).toEqual(p("2026-07-16", "2026-08-15"));
    expect(periodContaining(s, "2026-08-15")).toEqual(p("2026-07-16", "2026-08-15")); // on payday
    expect(periodContaining(s, "2026-08-20")).toEqual(p("2026-08-16", "2026-09-15"));
  });

  it("dayOfMonth=31 clamps to short months", () => {
    const s: PaySchedule = { frequency: "MONTHLY", dayOfMonth: 31 };
    // Feb 2026 (28 days): payday clamps to Feb 28; period is Feb 1 – Feb 28.
    expect(periodContaining(s, "2026-02-10")).toEqual(p("2026-02-01", "2026-02-28"));
    // April (30 days) clamps to Apr 30; starts day after Mar 31.
    expect(periodContaining(s, "2026-04-10")).toEqual(p("2026-04-01", "2026-04-30"));
    // Leap Feb 2028 (29 days).
    expect(periodContaining(s, "2028-02-10")).toEqual(p("2028-02-01", "2028-02-29"));
  });

  it("handles the December → January year boundary", () => {
    const s: PaySchedule = { frequency: "MONTHLY", dayOfMonth: 15 };
    expect(periodContaining(s, "2026-01-05")).toEqual(p("2025-12-16", "2026-01-15"));
  });
});

describe("navigation invariants", () => {
  const schedules: PaySchedule[] = [
    { frequency: "BIWEEKLY", anchorPayday: "2026-08-21" },
    { frequency: "MONTHLY", dayOfMonth: 15 },
    { frequency: "MONTHLY", dayOfMonth: 31 }, // exercises clamping across steps
  ];

  it.each(schedules)("next/previous round-trip and stay contiguous (%o)", (sched) => {
    let cur = periodContaining(sched, "2026-08-10");
    for (let i = 0; i < 14; i++) {
      const nxt = nextPeriod(sched, cur);
      // Contiguous: next starts the day after the current period closes.
      expect(nxt.start).toBe(dayAfter(cur.end));
      // Round-trip: previous(next(p)) === p.
      expect(previousPeriod(sched, nxt)).toEqual(cur);
      // payday is always the last day.
      expect(nxt.payday).toBe(nxt.end);
      cur = nxt;
    }
  });
});

describe("recentPeriods", () => {
  it("returns back + current + fwd periods, oldest first, all contiguous", () => {
    const s: PaySchedule = { frequency: "BIWEEKLY", anchorPayday: "2026-08-21" };
    const list = recentPeriods(s, "2026-08-17", 2, 1);
    expect(list).toHaveLength(4);
    // Current (containing Aug 17) sits at index 2 (after the 2 "back" periods).
    expect(list[2]).toEqual(p("2026-08-08", "2026-08-21"));
    for (let i = 1; i < list.length; i++) {
      expect(list[i].start).toBe(dayAfter(list[i - 1].end));
    }
  });
});
