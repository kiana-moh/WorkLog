import { describe, expect, it } from "vitest";
import { centsToDollars, computePayCents } from "./money";

describe("centsToDollars", () => {
  it("formats whole and fractional amounts", () => {
    expect(centsToDollars(12345)).toBe("$123.45");
    expect(centsToDollars(100)).toBe("$1.00");
    expect(centsToDollars(99)).toBe("$0.99");
    expect(centsToDollars(5)).toBe("$0.05");
    expect(centsToDollars(0)).toBe("$0.00");
  });

  it("formats large amounts without float artifacts", () => {
    expect(centsToDollars(123456789)).toBe("$1234567.89");
    // 0.1 + 0.2 style pitfalls can't occur: input is integer cents.
    expect(centsToDollars(30)).toBe("$0.30");
  });

  it("handles negatives with a leading minus sign", () => {
    expect(centsToDollars(-12345)).toBe("-$123.45");
    expect(centsToDollars(-5)).toBe("-$0.05");
    expect(centsToDollars(-100)).toBe("-$1.00");
  });

  it("throws on non-integer input", () => {
    expect(() => centsToDollars(1.5)).toThrow(/must be an integer/);
    expect(() => centsToDollars(Number.NaN)).toThrow(/must be an integer/);
    expect(() => centsToDollars(Number.POSITIVE_INFINITY)).toThrow(/must be an integer/);
  });
});

describe("computePayCents", () => {
  it("computes exact pay for whole-hour multiples", () => {
    // 90 min at $20/hr = $30.00
    expect(computePayCents(90, 2000)).toBe(3000);
    // 8h at $25/hr = $200.00
    expect(computePayCents(480, 2500)).toBe(20000);
    // 60 min at $33.33/hr = exactly 3333 cents
    expect(computePayCents(60, 3333)).toBe(3333);
  });

  it("rounds to the nearest cent, half up", () => {
    // 1 min at 2000 c/hr = 33.33... → 33
    expect(computePayCents(1, 2000)).toBe(33);
    // 2 min at 2000 c/hr = 66.66... → 67
    expect(computePayCents(2, 2000)).toBe(67);
    // exactly .5 cents rounds up: 1 min at 30 c/hr = 0.5 → 1
    expect(computePayCents(1, 30)).toBe(1);
    // 3 min at 1850 c/hr = 92.5 → 93
    expect(computePayCents(3, 1850)).toBe(93);
    // just below half rounds down: 1 min at 20 c/hr = 0.333... → 0
    expect(computePayCents(1, 20)).toBe(0);
    // just above half rounds up: 59 min at 1 c/hr = 0.983... → 1
    expect(computePayCents(59, 1)).toBe(1);
  });

  it("returns zero when either input is zero", () => {
    expect(computePayCents(0, 2000)).toBe(0);
    expect(computePayCents(90, 0)).toBe(0);
    expect(computePayCents(0, 0)).toBe(0);
  });

  it("stays exact over long spans (integer arithmetic, no float drift)", () => {
    // A full year of 40h weeks at $99.99/hr: 2080h = 124800 min.
    expect(computePayCents(124800, 9999)).toBe(9999 * 2080);
  });

  it("throws on negative inputs", () => {
    expect(() => computePayCents(-1, 2000)).toThrow(/minutes must not be negative/);
    expect(() => computePayCents(90, -2000)).toThrow(/rateCentsPerHour must not be negative/);
  });

  it("throws on non-integer inputs", () => {
    expect(() => computePayCents(90.5, 2000)).toThrow(/minutes must be an integer/);
    expect(() => computePayCents(90, 2000.5)).toThrow(/rateCentsPerHour must be an integer/);
    expect(() => computePayCents(Number.NaN, 2000)).toThrow(/minutes must be an integer/);
  });
});
