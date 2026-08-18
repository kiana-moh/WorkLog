import { describe, expect, it, vi } from "vitest";
import { InvalidPayInputError } from "./errors";
import {
  type ComputedPeriodPay,
  createPayService,
  type UserPeriodPay,
} from "./pay.service";
import type {
  ApprovalStatusValue,
  OvertimeApprovalRecord,
  PayrollUser,
  WorkSessionRecord,
} from "./ports";

const TZ = "America/Toronto";

function session(
  userId: string,
  clockIn: string,
  clockOut: string | null,
  id = `ws_${userId}_${clockIn}`,
): WorkSessionRecord {
  return {
    id,
    userId,
    clockIn: new Date(clockIn),
    clockOut: clockOut ? new Date(clockOut) : null,
    location: "OFFICE",
  };
}

function approval(
  userId: string,
  workDate: string,
  status: ApprovalStatusValue,
): OvertimeApprovalRecord {
  return {
    id: `ot_${userId}_${workDate}`,
    userId,
    workDate,
    totalMinutes: 0,
    status,
    reviewedById: status === "PENDING" ? null : "admin_1",
    reviewedAt: status === "PENDING" ? null : new Date("2026-07-01T00:00:00Z"),
    note: null,
  };
}

interface Options {
  sessions?: WorkSessionRecord[];
  approvals?: OvertimeApprovalRecord[];
  directory?: PayrollUser[];
}

function makeService(options: Options = {}) {
  const sessionsList = options.sessions ?? [];
  const approvalsList = options.approvals ?? [];
  const directory = options.directory ?? [];

  const sessions = {
    findByUserWithClockInBetween: vi.fn(async (userId: string, start: Date, end: Date) =>
      sessionsList.filter(
        (s) =>
          s.userId === userId &&
          s.clockIn.getTime() >= start.getTime() &&
          s.clockIn.getTime() < end.getTime(),
      ),
    ),
  };
  const overtime = {
    listForUserInRange: vi.fn(
      async (userId: string, startWorkDate: string, endWorkDate: string) =>
        approvalsList.filter(
          (a) =>
            a.userId === userId &&
            a.workDate >= startWorkDate &&
            a.workDate <= endWorkDate,
        ),
    ),
  };
  const users = {
    findWithRate: vi.fn(async (userId: string) =>
      directory.find((u) => u.id === userId) ?? null,
    ),
    listActiveWithRates: vi.fn(async () => directory),
  };

  const service = createPayService({
    sessions,
    overtime,
    users,
    getTimeZone: () => TZ,
    getOvertimeThreshold: () => 480,
  });
  return { sessions, overtime, users, service };
}

/** Narrow a result to the computed (rate-set) shape, or fail loudly. */
function computed(pay: UserPeriodPay): ComputedPeriodPay {
  if (!pay.rateSet) {
    throw new Error("expected a computed (rate-set) result, got rate-unset");
  }
  return pay;
}

describe("computeUserPeriodPay — basics", () => {
  it("a single 6h day at $20/hr → $120.00, zero overtime", async () => {
    const f = makeService({
      // 09:00–15:00 EDT = 13:00Z–19:00Z = 6h.
      sessions: [session("u1", "2026-06-15T13:00:00Z", "2026-06-15T19:00:00Z")],
    });

    const p = computed(
      await f.service.computeUserPeriodPay("u1", "2026-06-15", "2026-06-15", 2000),
    );

    expect(p.totalRegularMinutes).toBe(360);
    expect(p.totalOvertimeMinutes).toBe(0);
    expect(p.regularCents).toBe(12000);
    expect(p.payableOvertimeCents).toBe(0);
    expect(p.totalPayableCents).toBe(12000);
    expect(p.totalPayableDisplay).toBe("$120.00");
    expect(p.days).toHaveLength(1);
  });

  it("returns a typed rate-unset result (never $0) when the rate is null", async () => {
    const f = makeService({
      sessions: [session("u1", "2026-06-15T13:00:00Z", "2026-06-15T19:00:00Z")],
    });

    const p = await f.service.computeUserPeriodPay("u1", "2026-06-15", "2026-06-15", null);

    expect(p.rateSet).toBe(false);
    expect(p).not.toHaveProperty("totalPayableCents");
  });

  it("excludes sessions whose workDate falls outside the period", async () => {
    const f = makeService({
      sessions: [
        session("u1", "2026-05-31T13:00:00Z", "2026-05-31T19:00:00Z", "before"), // day before
        session("u1", "2026-06-15T13:00:00Z", "2026-06-15T19:00:00Z", "inside"),
        session("u1", "2026-07-01T13:00:00Z", "2026-07-01T19:00:00Z", "after"), // day after
      ],
    });

    const p = computed(
      await f.service.computeUserPeriodPay("u1", "2026-06-01", "2026-06-30", 2000),
    );

    expect(p.days).toHaveLength(1);
    expect(p.days[0].workDate).toBe("2026-06-15");
  });
});

describe("computeUserPeriodPay — daily overtime (not period-summed)", () => {
  // 9h Mon + 7h Tue = 16h total. The 8h threshold is DAILY, so this is
  // 1h overtime (Mon) + 15h regular — NOT zero, and NOT 8h.
  const sessions = [
    session("u1", "2026-06-01T13:00:00Z", "2026-06-01T22:00:00Z"), // Mon 9h
    session("u1", "2026-06-02T13:00:00Z", "2026-06-02T20:00:00Z"), // Tue 7h
  ];

  it("splits overtime per day: 9h Mon + 7h Tue → 1h OT, 15h regular (exact cents)", async () => {
    const f = makeService({
      sessions,
      approvals: [approval("u1", "2026-06-01", "APPROVED")],
    });

    const p = computed(
      await f.service.computeUserPeriodPay("u1", "2026-06-01", "2026-06-30", 2000),
    );

    expect(p.totalRegularMinutes).toBe(900); // 15h
    expect(p.totalOvertimeMinutes).toBe(60); // 1h — the proof it is daily, not 8h
    expect(p.regularCents).toBe(30000); // $300.00
    expect(p.payableOvertimeCents).toBe(2000); // $20.00 at 1.0×
    expect(p.totalPayableCents).toBe(32000); // $320.00
  });

  it("applies overtimeMultiplier 1.5 to the overtime hour only (regular unaffected)", async () => {
    const f = makeService({
      sessions,
      approvals: [approval("u1", "2026-06-01", "APPROVED")],
    });

    const p = computed(
      await f.service.computeUserPeriodPay("u1", "2026-06-01", "2026-06-30", 2000, 1.5),
    );

    expect(p.overtimeRateCents).toBe(3000); // $30/hr
    expect(p.regularCents).toBe(30000); // unchanged
    expect(p.payableOvertimeCents).toBe(3000); // 1h at $30 = $30.00
    expect(p.totalPayableCents).toBe(33000); // $330.00
  });
});

describe("computeUserPeriodPay — rounding (round-half-up via computePayCents, no drift)", () => {
  it("1 min at $20/hr rounds 33.33¢ down to 33¢", async () => {
    const f = makeService({
      sessions: [session("u1", "2026-06-10T13:00:00Z", "2026-06-10T13:01:00Z")],
    });
    const p = computed(
      await f.service.computeUserPeriodPay("u1", "2026-06-10", "2026-06-10", 2000),
    );
    expect(p.totalPayableCents).toBe(33);
  });

  it("1 min at 30¢/hr rounds exactly 0.5¢ UP to 1¢ (half-up)", async () => {
    const f = makeService({
      sessions: [session("u1", "2026-06-10T13:00:00Z", "2026-06-10T13:01:00Z")],
    });
    const p = computed(
      await f.service.computeUserPeriodPay("u1", "2026-06-10", "2026-06-10", 30),
    );
    expect(p.totalPayableCents).toBe(1);
  });

  it("aggregates per-computation with no float drift across a 20-day month", async () => {
    const sessions: WorkSessionRecord[] = [];
    for (let d = 1; d <= 20; d++) {
      const day = String(d).padStart(2, "0");
      sessions.push(session("u1", `2026-06-${day}T13:00:00Z`, `2026-06-${day}T13:01:00Z`));
    }
    const f = makeService({ sessions });

    const p = computed(
      await f.service.computeUserPeriodPay("u1", "2026-06-01", "2026-06-30", 2000),
    );

    expect(p.days).toHaveLength(20);
    expect(p.days.every((d) => d.regularCents === 33)).toBe(true);
    // 20 × 33¢ = 660¢ — integer sum of per-day rounded figures, not 20×33.33.
    expect(p.totalPayableCents).toBe(660);
    expect(Number.isInteger(p.totalPayableCents)).toBe(true);
    // The drill-down reconciles exactly to the total.
    const sumOfDays = p.days.reduce((acc, d) => acc + d.regularCents + d.overtimeCents, 0);
    expect(sumOfDays).toBe(p.totalPayableCents);
  });
});

describe("computeUserPeriodPay — overtime approval treatment", () => {
  // A 9h day → 480 regular + 60 overtime, at $20/hr.
  const nineHourDay = [session("u1", "2026-06-01T13:00:00Z", "2026-06-01T22:00:00Z")];

  for (const status of ["REJECTED", "PENDING"] as const) {
    it(`excludes ${status} overtime from the payable total but still surfaces it`, async () => {
      const f = makeService({
        sessions: nineHourDay,
        approvals: [approval("u1", "2026-06-01", status)],
      });

      const p = computed(
        await f.service.computeUserPeriodPay("u1", "2026-06-01", "2026-06-30", 2000),
      );

      expect(p.regularCents).toBe(16000); // regular always payable
      expect(p.payableOvertimeCents).toBe(0); // not approved → not payable
      expect(p.unapprovedOvertimeCents).toBe(2000); // surfaced separately
      expect(p.totalPayableCents).toBe(16000);
      expect(p.days[0].approvalStatus).toBe(status);
      expect(p.days[0].overtimePayable).toBe(false);
      expect(p.days[0].overtimeCents).toBe(2000);
    });
  }

  it("treats overtime with NO approval record as unapproved (excluded)", async () => {
    const f = makeService({ sessions: nineHourDay }); // no approvals at all

    const p = computed(
      await f.service.computeUserPeriodPay("u1", "2026-06-01", "2026-06-30", 2000),
    );

    expect(p.days[0].approvalStatus).toBe("NONE");
    expect(p.payableOvertimeCents).toBe(0);
    expect(p.unapprovedOvertimeCents).toBe(2000);
    expect(p.totalPayableCents).toBe(16000);
  });
});

describe("computeUserPeriodPay — open sessions", () => {
  it("excludes an open session from the total and flags its count", async () => {
    const f = makeService({
      sessions: [
        session("u1", "2026-06-10T13:00:00Z", "2026-06-10T19:00:00Z"), // completed 6h
        session("u1", "2026-06-12T13:00:00Z", null), // open — no clockOut
      ],
    });

    const p = computed(
      await f.service.computeUserPeriodPay("u1", "2026-06-01", "2026-06-30", 2000),
    );

    expect(p.excludedOpenSessionCount).toBe(1);
    expect(p.totalPayableCents).toBe(12000); // only the completed 6h
    expect(p.days).toHaveLength(1); // the open day contributes no payable time
    expect(p.days[0].workDate).toBe("2026-06-10");
  });
});

describe("computeUserPeriodPay — DST spring-forward (true elapsed, through the money layer)", () => {
  it("counts real elapsed minutes across the 2025-03-09 gap and pays on them", async () => {
    // 01:30 EST (06:30Z) → 11:30 EDT (15:30Z). Wall clock reads 10h; the clocks
    // jumped 02:00→03:00, so only 9h (540 min) actually elapsed.
    const f = makeService({
      sessions: [session("u1", "2025-03-09T06:30:00Z", "2025-03-09T15:30:00Z")],
      approvals: [approval("u1", "2025-03-09", "APPROVED")],
    });

    const p = computed(
      await f.service.computeUserPeriodPay("u1", "2025-03-01", "2025-03-31", 2000),
    );

    expect(p.days).toHaveLength(1);
    expect(p.days[0].workDate).toBe("2025-03-09");
    // 540 real minutes (480 + 60), NOT 600 wall-clock minutes.
    expect(p.days[0].regularMinutes + p.days[0].overtimeMinutes).toBe(540);
    expect(p.totalOvertimeMinutes).toBe(60);
    expect(p.regularCents).toBe(16000); // 8h @ $20
    expect(p.payableOvertimeCents).toBe(2000); // 1h @ $20 (approved)
    expect(p.totalPayableCents).toBe(18000); // $180.00
  });
});

describe("computeUserPeriodPay — input guards", () => {
  it("throws InvalidPayInputError when periodEnd is before periodStart", async () => {
    const f = makeService();
    await expect(
      f.service.computeUserPeriodPay("u1", "2026-06-30", "2026-06-01", 2000),
    ).rejects.toBeInstanceOf(InvalidPayInputError);
  });

  it("throws InvalidPayInputError for an overtime multiplier below 1", async () => {
    const f = makeService();
    await expect(
      f.service.computeUserPeriodPay("u1", "2026-06-01", "2026-06-30", 2000, 0.5),
    ).rejects.toBeInstanceOf(InvalidPayInputError);
  });
});

describe("computeAllUsersPeriodPay", () => {
  it("isolates each user's hours and flags unset-rate users", async () => {
    const f = makeService({
      directory: [
        { id: "A", name: "Ann", rateCents: 2500 },
        { id: "B", name: "Bo", rateCents: 3000 },
        { id: "C", name: "Cy", rateCents: null },
      ],
      sessions: [
        session("A", "2026-06-01T13:00:00Z", "2026-06-01T23:00:00Z"), // A: 10h
        session("B", "2026-06-01T13:00:00Z", "2026-06-01T19:00:00Z"), // B: 6h
      ],
      approvals: [approval("A", "2026-06-01", "APPROVED")],
    });

    const result = await f.service.computeAllUsersPeriodPay("2026-06-01", "2026-06-30");
    const byId = new Map(result.users.map((r) => [r.userId, r]));

    const a = byId.get("A");
    const b = byId.get("B");
    const c = byId.get("C");
    if (!a?.rateSet || !b?.rateSet) throw new Error("A and B should be rate-set");

    // A: 10h @ $25 = 8h reg (20000) + 2h OT approved (120min×2500÷60 = 5000) = 25000.
    expect(a.totalPayableCents).toBe(25000);
    // B: 6h @ $30 = 18000, no overtime — A's hours never bleed into B.
    expect(b.totalPayableCents).toBe(18000);
    expect(b.totalOvertimeMinutes).toBe(0);
    // C: rate unset, flagged not zeroed.
    expect(c?.rateSet).toBe(false);
  });

  it("full-month multi-user payroll totals to the exact hand-computed cent", async () => {
    const f = makeService({
      directory: [
        { id: "A", name: "Ann", rateCents: 2500 },
        { id: "B", name: "Bo", rateCents: 3000 },
        { id: "C", name: "Cy", rateCents: null },
      ],
      sessions: [
        session("A", "2026-06-01T13:00:00Z", "2026-06-01T21:00:00Z"), // A 8h
        session("A", "2026-06-02T13:00:00Z", "2026-06-02T23:00:00Z"), // A 10h
        session("B", "2026-06-01T13:00:00Z", "2026-06-01T22:00:00Z"), // B 9h
      ],
      approvals: [
        approval("A", "2026-06-02", "APPROVED"), // A's 2h OT is payable
        approval("B", "2026-06-01", "REJECTED"), // B's 1h OT is NOT payable
      ],
    });

    const result = await f.service.computeAllUsersPeriodPay("2026-06-01", "2026-06-30");
    const byId = new Map(result.users.map((r) => [r.userId, r]));
    const a = byId.get("A");
    const b = byId.get("B");
    const c = byId.get("C");
    if (!a?.rateSet || !b?.rateSet) throw new Error("A and B should be rate-set");

    // A @ $25: 8h(20000) + [8h reg(20000) + 2h OT approved(5000)] = 45000.
    expect(a.regularCents).toBe(40000);
    expect(a.payableOvertimeCents).toBe(5000);
    expect(a.totalPayableCents).toBe(45000);

    // B @ $30: 8h reg(24000) + 1h OT REJECTED(3000, unpaid). Payable 24000.
    expect(b.regularCents).toBe(24000);
    expect(b.payableOvertimeCents).toBe(0);
    expect(b.unapprovedOvertimeCents).toBe(3000);
    expect(b.totalPayableCents).toBe(24000);

    // C: unset rate.
    expect(c?.rateSet).toBe(false);

    // Grand payable across rate-set users = $690.00.
    const grand = result.users
      .filter((r) => r.rateSet)
      .reduce((acc, r) => acc + (r.rateSet ? r.totalPayableCents : 0), 0);
    expect(grand).toBe(69000);
  });
});

describe("listActiveUsersPeriodPay (detailed — keeps per-day breakdown)", () => {
  it("returns each active user's full pay (with days) and their name, rate-unset preserved", async () => {
    const f = makeService({
      directory: [
        { id: "A", name: "Ann", rateCents: 2500 },
        { id: "C", name: "Cy", rateCents: null },
      ],
      sessions: [
        session("A", "2026-06-01T13:00:00Z", "2026-06-01T21:00:00Z"), // A 8h
        session("A", "2026-06-02T13:00:00Z", "2026-06-02T19:00:00Z"), // A 6h
      ],
    });

    const result = await f.service.listActiveUsersPeriodPay("2026-06-01", "2026-06-30");
    const byId = new Map(result.users.map((r) => [r.user.id, r]));

    const a = byId.get("A");
    const c = byId.get("C");
    expect(a?.user.name).toBe("Ann");
    // The detailed shape keeps `days` (the flat summary row discards them).
    const aPay = computed(a?.pay ?? ({} as UserPeriodPay));
    expect(aPay.days).toHaveLength(2);
    expect(aPay.days.map((d) => d.workDate)).toEqual(["2026-06-01", "2026-06-02"]);
    expect(aPay.totalPayableCents).toBe(35000); // (8h + 6h) × $25 = $350.00

    // Rate-unset users are surfaced with the typed rate-unset pay, never zeroed.
    expect(c?.pay.rateSet).toBe(false);
  });
});
