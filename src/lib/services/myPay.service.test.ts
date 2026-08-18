import { describe, expect, it, vi } from "vitest";
import { createMyPayService } from "./myPay.service";
import type { UserPeriodPay } from "./pay.service";
import type { PayScheduleRecord } from "./ports";

const TZ = "America/Toronto";
// 16:00Z on 2026-08-17 is mid-afternoon in Toronto (EDT) → workDate 2026-08-17.
const NOW = new Date("2026-08-17T16:00:00Z");

function makeService(schedule: PayScheduleRecord | null, pay: UserPeriodPay) {
  const computeUserPeriodPayForUser = vi.fn(async () => pay);
  const service = createMyPayService({
    pay: { computeUserPeriodPayForUser },
    schedule: { getSchedule: vi.fn(async () => schedule) },
    getTimeZone: () => TZ,
  });
  return { service, computeUserPeriodPayForUser };
}

const RATE_SET: UserPeriodPay = {
  userId: "u1",
  rateSet: true,
  periodStart: "2026-08-08",
  periodEnd: "2026-08-17",
  rateCentsPerHour: 3000,
  overtimeMultiplier: 1,
  overtimeRateCents: 3000,
  days: [],
  totalRegularMinutes: 480,
  totalOvertimeMinutes: 0,
  regularCents: 24000,
  payableOvertimeCents: 0,
  unapprovedOvertimeCents: 0,
  totalPayableCents: 24000,
  totalPayableDisplay: "$240.00",
  excludedOpenSessionCount: 0,
};

describe("myPayService.getMyCurrentPeriodPay", () => {
  it("resolves the biweekly period and forwards the caller's own id, clamped to today", async () => {
    const { service, computeUserPeriodPayForUser } = makeService(
      { frequency: "BIWEEKLY", anchorPayday: "2026-08-21", dayOfMonth: null },
      RATE_SET,
    );

    const result = await service.getMyCurrentPeriodPay("u1", {}, NOW);

    // Period Aug 08 – Aug 21 (pays Aug 21); report end clamped to today (Aug 17).
    expect(result.period.start).toBe("2026-08-08");
    expect(result.period.end).toBe("2026-08-21");
    expect(result.nextPayday).toBe("2026-08-21");
    expect(computeUserPeriodPayForUser).toHaveBeenCalledWith("u1", "2026-08-08", "2026-08-17");
  });

  it("honours an explicit ?start&end override", async () => {
    const { service, computeUserPeriodPayForUser } = makeService(
      { frequency: "BIWEEKLY", anchorPayday: "2026-08-21", dayOfMonth: null },
      RATE_SET,
    );

    await service.getMyCurrentPeriodPay("u1", { start: "2026-07-01", end: "2026-07-15" }, NOW);

    expect(computeUserPeriodPayForUser).toHaveBeenCalledWith("u1", "2026-07-01", "2026-07-15");
  });

  it("passes through a rate-unset result", async () => {
    const unset: UserPeriodPay = {
      userId: "u1",
      rateSet: false,
      periodStart: "2026-08-08",
      periodEnd: "2026-08-17",
      totalRegularMinutes: 300,
      totalOvertimeMinutes: 0,
      excludedOpenSessionCount: 0,
    };
    const { service } = makeService(null, unset); // no schedule → month fallback
    const result = await service.getMyCurrentPeriodPay("u1", {}, NOW);
    expect(result.pay.rateSet).toBe(false);
    // Month fallback has no payday.
    expect(result.nextPayday).toBeNull();
  });
});
