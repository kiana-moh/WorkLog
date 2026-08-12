import { describe, expect, it } from "vitest";
import {
  durationMinutes,
  previousDate,
  splitRegularAndOvertimeMinutes,
  workDateFor,
} from "./time";

const TORONTO = "America/Toronto";

describe("previousDate", () => {
  it("returns the day before within a month", () => {
    expect(previousDate("2026-08-17")).toBe("2026-08-16");
  });

  it("crosses month boundaries", () => {
    expect(previousDate("2026-08-01")).toBe("2026-07-31");
  });

  it("crosses year boundaries", () => {
    expect(previousDate("2026-01-01")).toBe("2025-12-31");
  });

  it("handles the leap day", () => {
    expect(previousDate("2024-03-01")).toBe("2024-02-29");
  });

  it("rejects a malformed date", () => {
    expect(() => previousDate("2026-8-1")).toThrow();
    expect(() => previousDate("nonsense")).toThrow();
  });
});

describe("durationMinutes", () => {
  it("returns whole minutes between two instants", () => {
    const start = new Date("2025-06-02T09:00:00Z");
    expect(durationMinutes(start, new Date("2025-06-02T10:00:00Z"))).toBe(60);
    expect(durationMinutes(start, new Date("2025-06-02T09:01:00Z"))).toBe(1);
    expect(durationMinutes(start, new Date("2025-06-03T09:00:00Z"))).toBe(1440);
  });

  it("floors partial minutes", () => {
    const start = new Date("2025-06-02T09:00:00Z");
    expect(durationMinutes(start, new Date("2025-06-02T09:01:30Z"))).toBe(1);
    expect(durationMinutes(start, new Date("2025-06-02T09:00:59Z"))).toBe(0);
    expect(durationMinutes(start, new Date("2025-06-02T09:59:59Z"))).toBe(59);
  });

  it("throws when end is not after start", () => {
    const t = new Date("2025-06-02T09:00:00Z");
    expect(() => durationMinutes(t, new Date(t.getTime()))).toThrow(/must be after start/);
    expect(() => durationMinutes(t, new Date("2025-06-02T08:59:00Z"))).toThrow(
      /must be after start/,
    );
  });

  it("throws on invalid dates", () => {
    expect(() => durationMinutes(new Date("nope"), new Date())).toThrow(/valid Date/);
    expect(() => durationMinutes(new Date(), new Date("nope"))).toThrow(/valid Date/);
  });
});

describe("workDateFor", () => {
  it("uses the calendar day of the given time zone, not UTC", () => {
    // 23:30 Toronto on Jan 1 has already rolled to Jan 2, 04:30 UTC.
    const lateEveningToronto = new Date("2025-01-02T04:30:00Z");
    expect(workDateFor(lateEveningToronto, TORONTO)).toBe("2025-01-01");
    expect(workDateFor(lateEveningToronto, "UTC")).toBe("2025-01-02");

    // The spec's example: 03:00 UTC on Jan 2 is 22:00 Jan 1 in Toronto.
    expect(workDateFor(new Date("2025-01-02T03:00:00Z"), TORONTO)).toBe("2025-01-01");
  });

  it("uses the zone's own day boundary in the other direction too", () => {
    // 00:30 Toronto on Jun 3 is still 04:30 UTC Jun 3 (EDT, UTC-4).
    expect(workDateFor(new Date("2025-06-03T04:30:00Z"), TORONTO)).toBe("2025-06-03");
    // 19:59 Toronto Jun 2 = 23:59 UTC Jun 2 — same day in both.
    expect(workDateFor(new Date("2025-06-02T23:59:00Z"), TORONTO)).toBe("2025-06-02");
  });

  it("throws on invalid dates", () => {
    expect(() => workDateFor(new Date("nope"), TORONTO)).toThrow(/valid Date/);
  });
});

describe("DST transitions in America/Toronto", () => {
  describe("spring forward (2025-03-09, 02:00 EST → 03:00 EDT)", () => {
    // 01:30 EST is 06:30 UTC; 03:30 EDT is 07:30 UTC. The wall clock shows a
    // 2-hour gap (01:30 → 03:30) but only 1 real hour elapsed.
    const beforeJump = new Date("2025-03-09T06:30:00Z"); // 01:30 EST
    const afterJump = new Date("2025-03-09T07:30:00Z"); // 03:30 EDT

    it("durations reflect true elapsed time, not wall-clock arithmetic", () => {
      expect(durationMinutes(beforeJump, afterJump)).toBe(60);
    });

    it("both sides of the jump land on the same Toronto work date", () => {
      expect(workDateFor(beforeJump, TORONTO)).toBe("2025-03-09");
      expect(workDateFor(afterJump, TORONTO)).toBe("2025-03-09");
    });

    it("assigns the shortened day's late evening to the correct date", () => {
      // 23:30 EDT on Mar 9 = 03:30 UTC on Mar 10.
      expect(workDateFor(new Date("2025-03-10T03:30:00Z"), TORONTO)).toBe("2025-03-09");
    });
  });

  describe("fall back (2025-11-02, 02:00 EDT → 01:00 EST)", () => {
    // The 01:00-02:00 wall hour happens twice: first as EDT (UTC-4), then as
    // EST (UTC-5). These two instants both display as "01:30" in Toronto.
    const firstOneThirty = new Date("2025-11-02T05:30:00Z"); // 01:30 EDT
    const secondOneThirty = new Date("2025-11-02T06:30:00Z"); // 01:30 EST

    it("two instants with identical wall-clock time are a real hour apart", () => {
      expect(durationMinutes(firstOneThirty, secondOneThirty)).toBe(60);
    });

    it("a span across the repeated hour counts true minutes, not wall-clock", () => {
      // 00:30 EDT (04:30 UTC) → 01:30 EST (06:30 UTC): wall clock suggests
      // 60 minutes; the employee actually worked 120.
      expect(
        durationMinutes(new Date("2025-11-02T04:30:00Z"), secondOneThirty),
      ).toBe(120);
    });

    it("the lengthened day still maps to a single Toronto work date", () => {
      expect(workDateFor(firstOneThirty, TORONTO)).toBe("2025-11-02");
      expect(workDateFor(secondOneThirty, TORONTO)).toBe("2025-11-02");
      // 23:30 EST on Nov 2 = 04:30 UTC on Nov 3.
      expect(workDateFor(new Date("2025-11-03T04:30:00Z"), TORONTO)).toBe("2025-11-02");
    });
  });
});

describe("splitRegularAndOvertimeMinutes", () => {
  it("splits around the default 480-minute (8 h) threshold", () => {
    expect(splitRegularAndOvertimeMinutes(480)).toEqual({ regular: 480, overtime: 0 });
    expect(splitRegularAndOvertimeMinutes(481)).toEqual({ regular: 480, overtime: 1 });
    expect(splitRegularAndOvertimeMinutes(0)).toEqual({ regular: 0, overtime: 0 });
    // A 10-hour day: 8 h regular + 2 h overtime.
    expect(splitRegularAndOvertimeMinutes(600)).toEqual({ regular: 480, overtime: 120 });
    expect(splitRegularAndOvertimeMinutes(479)).toEqual({ regular: 479, overtime: 0 });
  });

  it("honours a custom threshold", () => {
    expect(splitRegularAndOvertimeMinutes(400, 300)).toEqual({ regular: 300, overtime: 100 });
    expect(splitRegularAndOvertimeMinutes(200, 300)).toEqual({ regular: 200, overtime: 0 });
  });

  it("throws on negative or non-integer input", () => {
    expect(() => splitRegularAndOvertimeMinutes(-1)).toThrow(/non-negative integer/);
    expect(() => splitRegularAndOvertimeMinutes(480.5)).toThrow(/non-negative integer/);
    expect(() => splitRegularAndOvertimeMinutes(480, -60)).toThrow(/non-negative integer/);
    expect(() => splitRegularAndOvertimeMinutes(480, 60.5)).toThrow(/non-negative integer/);
  });
});
