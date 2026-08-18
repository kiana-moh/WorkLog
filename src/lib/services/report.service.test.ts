import { describe, expect, it, vi } from "vitest";
import { centsToDollars } from "@/lib/money";
import type {
  AllUsersDetailedPeriodPay,
  ComputedPeriodPay,
  DayPay,
  RateUnsetPeriodPay,
} from "./pay.service";
import type { OpenSessionRow, OvertimeApprovalRecord } from "./ports";
import {
  allocateCentsByMinutes,
  buildCompanyTotals,
  buildHoursPerEmployee,
  buildSpendPerDay,
  buildSpendPerIssue,
  buildTeamRows,
  createReportService,
  eachDate,
  type PeriodIntervalRow,
  type ReportServiceDeps,
} from "./report.service";
import type { TaskView } from "./timesheet.service";

const TZ = "America/Toronto";

// --- builders -------------------------------------------------------------

function day(workDate: string, o: Partial<DayPay> = {}): DayPay {
  return {
    workDate,
    regularMinutes: o.regularMinutes ?? 0,
    overtimeMinutes: o.overtimeMinutes ?? 0,
    approvalStatus: o.approvalStatus ?? "NONE",
    overtimePayable: o.overtimePayable ?? false,
    regularCents: o.regularCents ?? 0,
    overtimeCents: o.overtimeCents ?? 0,
  };
}

function computed(o: {
  days: DayPay[];
  rateCentsPerHour?: number;
  excludedOpenSessionCount?: number;
}): ComputedPeriodPay {
  const totalRegularMinutes = o.days.reduce((a, d) => a + d.regularMinutes, 0);
  const totalOvertimeMinutes = o.days.reduce((a, d) => a + d.overtimeMinutes, 0);
  const regularCents = o.days.reduce((a, d) => a + d.regularCents, 0);
  const payableOvertimeCents = o.days.reduce(
    (a, d) => a + (d.overtimePayable ? d.overtimeCents : 0),
    0,
  );
  const unapprovedOvertimeCents = o.days.reduce(
    (a, d) => a + (d.overtimePayable ? 0 : d.overtimeCents),
    0,
  );
  const totalPayableCents = regularCents + payableOvertimeCents;
  return {
    userId: "unused",
    rateSet: true,
    periodStart: "2026-06-01",
    periodEnd: "2026-06-30",
    rateCentsPerHour: o.rateCentsPerHour ?? 2000,
    overtimeMultiplier: 1,
    overtimeRateCents: o.rateCentsPerHour ?? 2000,
    days: o.days,
    totalRegularMinutes,
    totalOvertimeMinutes,
    regularCents,
    payableOvertimeCents,
    unapprovedOvertimeCents,
    totalPayableCents,
    totalPayableDisplay: centsToDollars(totalPayableCents),
    excludedOpenSessionCount: o.excludedOpenSessionCount ?? 0,
  };
}

function rateUnset(o: {
  totalRegularMinutes?: number;
  totalOvertimeMinutes?: number;
  excludedOpenSessionCount?: number;
}): RateUnsetPeriodPay {
  return {
    userId: "unused",
    rateSet: false,
    periodStart: "2026-06-01",
    periodEnd: "2026-06-30",
    totalRegularMinutes: o.totalRegularMinutes ?? 0,
    totalOvertimeMinutes: o.totalOvertimeMinutes ?? 0,
    excludedOpenSessionCount: o.excludedOpenSessionCount ?? 0,
  };
}

function detailed(
  users: {
    id: string;
    name: string | null;
    role?: "ADMIN" | "EMPLOYEE";
    pay: ComputedPeriodPay | RateUnsetPeriodPay;
  }[],
): AllUsersDetailedPeriodPay {
  return {
    periodStart: "2026-06-01",
    periodEnd: "2026-06-30",
    users: users.map((u) => ({ user: { id: u.id, name: u.name, role: u.role }, pay: u.pay })),
  };
}

function issueTask(issueNumber: number, title: string, repo = "example/app"): TaskView {
  return {
    kind: "GITHUB_ISSUE",
    repo,
    issueNumber,
    issueTitle: title,
    issueUrl: `https://github.com/${repo}/issues/${issueNumber}`,
    description: null,
  };
}

const FREE_TASK: TaskView = {
  kind: "FREE_TEXT",
  repo: null,
  issueNumber: null,
  issueTitle: null,
  issueUrl: null,
  description: "Sprint planning",
};

function interval(
  userId: string,
  task: TaskView,
  startIso: string,
  endIso: string,
  o: { id?: string; manual?: boolean } = {},
): PeriodIntervalRow {
  return {
    id: o.id ?? `iv_${userId}_${startIso}`,
    userId,
    startedAt: new Date(startIso),
    endedAt: new Date(endIso),
    endedAtIsManual: o.manual ?? false,
    task,
  };
}

// --- allocateCentsByMinutes ----------------------------------------------

describe("allocateCentsByMinutes (largest remainder — sums exactly)", () => {
  it("splits proportionally with no drift", () => {
    expect(allocateCentsByMinutes(10000, [300, 300])).toEqual([5000, 5000]);
  });

  it("distributes the leftover cent to the largest remainder (never invents or drops one)", () => {
    // 100¢ over 1:1:1 → 33.33 each; leftover 1¢ to the first by tie-break.
    const out = allocateCentsByMinutes(100, [10, 10, 10]);
    expect(out.reduce((a, b) => a + b, 0)).toBe(100);
    expect(out).toEqual([34, 33, 33]);
  });

  it("returns zeros when there is no weight or no money", () => {
    expect(allocateCentsByMinutes(500, [0, 0])).toEqual([0, 0]);
    expect(allocateCentsByMinutes(0, [5, 5])).toEqual([0, 0]);
  });

  it("always reconciles for arbitrary inputs", () => {
    const weights = [7, 13, 5, 61, 2];
    const out = allocateCentsByMinutes(9999, weights);
    expect(out.reduce((a, b) => a + b, 0)).toBe(9999);
  });
});

describe("eachDate", () => {
  it("lists inclusive calendar days", () => {
    expect(eachDate("2026-06-01", "2026-06-03")).toEqual([
      "2026-06-01",
      "2026-06-02",
      "2026-06-03",
    ]);
  });
});

// --- buildSpendPerIssue ---------------------------------------------------

describe("buildSpendPerIssue (attribution reconciles to total payable)", () => {
  it("splits a person's pay between a logged issue and the unlogged remainder", () => {
    // $100 payable, 600 clocked min; 300 logged to issue #1, 300 unlogged.
    const d = detailed([
      {
        id: "u1",
        name: "Ann",
        pay: computed({ days: [day("2026-06-01", { regularMinutes: 600, regularCents: 10000 })] }),
      },
    ]);
    const intervals = [interval("u1", issueTask(1, "Fix login"), "2026-06-01T13:00:00Z", "2026-06-01T18:00:00Z")]; // 300 min

    const result = buildSpendPerIssue(d, intervals);

    const issue = result.bars.find((b) => b.kind === "issue");
    const untracked = result.bars.find((b) => b.kind === "untracked");
    expect(issue?.cents).toBe(5000);
    expect(untracked?.cents).toBe(5000);
    expect(untracked?.label).toBe("Untracked (free-text)");
    // Reconciliation: bars sum to total payable.
    expect(result.totalCents).toBe(10000);
  });

  it("folds free-text task time and unlogged time into one untracked bucket", () => {
    // $60, 360 clocked; 120 issue + 120 free-text + 120 unlogged.
    const d = detailed([
      {
        id: "u1",
        name: "Ann",
        pay: computed({ days: [day("2026-06-01", { regularMinutes: 360, regularCents: 6000 })] }),
      },
    ]);
    const intervals = [
      interval("u1", issueTask(1, "A"), "2026-06-01T13:00:00Z", "2026-06-01T15:00:00Z"), // 120
      interval("u1", FREE_TASK, "2026-06-01T15:00:00Z", "2026-06-01T17:00:00Z"), // 120
    ];

    const result = buildSpendPerIssue(d, intervals);
    expect(result.bars.find((b) => b.kind === "issue")?.cents).toBe(2000);
    // free-text (2000) + unlogged (2000) = 4000 untracked.
    expect(result.bars.find((b) => b.kind === "untracked")?.cents).toBe(4000);
    expect(result.totalCents).toBe(6000);
  });

  it("puts pay entirely in untracked when nothing was logged to a task", () => {
    const d = detailed([
      {
        id: "u1",
        name: "Ann",
        pay: computed({ days: [day("2026-06-01", { regularMinutes: 480, regularCents: 16000 })] }),
      },
    ]);

    const result = buildSpendPerIssue(d, []);
    expect(result.bars).toHaveLength(1);
    expect(result.bars[0].kind).toBe("untracked");
    expect(result.totalCents).toBe(16000);
  });

  it("keeps the top ten issues and folds the rest into Other, still reconciling", () => {
    // One user, $1200 over 12 issues of equal time (60 min each = 720 clocked).
    const d = detailed([
      {
        id: "u1",
        name: "Ann",
        pay: computed({ days: [day("2026-06-01", { regularMinutes: 720, regularCents: 120000 })] }),
      },
    ]);
    const intervals: PeriodIntervalRow[] = [];
    for (let n = 1; n <= 12; n++) {
      const startHour = n - 1; // 00:00..11:00, exactly 60 min each → 720 total
      intervals.push(
        interval(
          "u1",
          issueTask(n, `Issue ${n}`),
          `2026-06-01T${String(startHour).padStart(2, "0")}:00:00Z`,
          `2026-06-01T${String(n).padStart(2, "0")}:00:00Z`,
          { id: `iv${n}` },
        ),
      );
    }

    const result = buildSpendPerIssue(d, intervals);
    const issueBars = result.bars.filter((b) => b.kind === "issue");
    const other = result.bars.find((b) => b.kind === "other");
    expect(issueBars).toHaveLength(10);
    expect(other?.label).toBe("Other (2 issues)");
    // No unlogged remainder here (all clocked time logged), so untracked absent.
    expect(result.bars.some((b) => b.kind === "untracked")).toBe(false);
    expect(result.totalCents).toBe(120000);
  });

  it("excludes rate-unset users from spend entirely", () => {
    const d = detailed([
      { id: "u1", name: "Ann", pay: rateUnset({ totalRegularMinutes: 480 }) },
    ]);
    const result = buildSpendPerIssue(d, [
      interval("u1", issueTask(1, "A"), "2026-06-01T13:00:00Z", "2026-06-01T21:00:00Z"),
    ]);
    expect(result.totalCents).toBe(0);
    expect(result.bars).toHaveLength(0);
  });
});

// --- buildSpendPerDay -----------------------------------------------------

describe("buildSpendPerDay", () => {
  it("sums payable cents per day, counts distinct people, and includes empty days", () => {
    const d = detailed([
      {
        id: "u1",
        name: "Ann",
        pay: computed({ days: [day("2026-06-02", { regularMinutes: 480, regularCents: 16000 })] }),
      },
      {
        id: "u2",
        name: "Bo",
        pay: computed({ days: [day("2026-06-02", { regularMinutes: 300, regularCents: 10000 })] }),
      },
    ]);

    const result = buildSpendPerDay(d, "2026-06-01", "2026-06-03");
    expect(result).toHaveLength(3);
    const jun2 = result.find((x) => x.date === "2026-06-02")!;
    expect(jun2.cents).toBe(26000);
    expect(jun2.people).toBe(2);
    expect(jun2.minutes).toBe(780);
    // Empty day present with zeros (shows the gap, never hidden).
    expect(result.find((x) => x.date === "2026-06-01")!.cents).toBe(0);
  });

  it("counts only approved overtime toward a day's spend", () => {
    const d = detailed([
      {
        id: "u1",
        name: "Ann",
        pay: computed({
          days: [
            day("2026-06-01", {
              regularMinutes: 480,
              overtimeMinutes: 60,
              regularCents: 16000,
              overtimeCents: 2000,
              overtimePayable: false, // unapproved → excluded from spend
            }),
          ],
        }),
      },
    ]);
    expect(buildSpendPerDay(d, "2026-06-01", "2026-06-01")[0].cents).toBe(16000);
  });
});

// --- buildHoursPerEmployee ------------------------------------------------

describe("buildHoursPerEmployee", () => {
  it("splits regular/overtime, sorts by total desc, includes rate-unset, drops zero", () => {
    const d = detailed([
      {
        id: "u1",
        name: "Ann",
        pay: computed({ days: [day("2026-06-01", { regularMinutes: 300 })] }),
      },
      {
        id: "u2",
        name: "Bo",
        pay: rateUnset({ totalRegularMinutes: 480, totalOvertimeMinutes: 120 }),
      },
      { id: "u3", name: "Cy", pay: computed({ days: [] }) }, // zero hours → excluded
    ]);

    const rows = buildHoursPerEmployee(d);
    expect(rows.map((r) => r.name)).toEqual(["Bo", "Ann"]); // Bo 600 > Ann 300
    expect(rows[0]).toMatchObject({ regularMinutes: 480, overtimeMinutes: 120, totalMinutes: 600 });
  });
});

// --- buildTeamRows / buildCompanyTotals -----------------------------------

describe("buildTeamRows", () => {
  it("carries status/location, attention count, and rate-unset → null amount", () => {
    const d = detailed([
      {
        id: "u1",
        name: "Ann",
        pay: computed({ days: [day("2026-06-01", { regularMinutes: 480, regularCents: 16000 })] }),
      },
      { id: "u2", name: null, pay: rateUnset({ totalRegularMinutes: 120 }) },
    ]);
    const open = new Map<string, OpenSessionRow>([
      ["u1", { userId: "u1", location: "OFFICE", clockIn: new Date("2026-06-01T13:15:00Z") }],
    ]);
    const pending = new Map<string, number>([["u1", 2]]);

    const rows = buildTeamRows(d, open, pending, TZ);
    expect(rows[0]).toMatchObject({
      name: "Ann",
      clockedIn: true,
      location: "OFFICE",
      clockInLabel: "09:15", // 13:15Z → 09:15 America/Toronto (EDT)
      periodMinutes: 480,
      totalPayableCents: 16000,
      attentionCount: 2,
    });
    // Missing name stated literally; rate-unset amount is null (never $0.00).
    expect(rows[1]).toMatchObject({
      name: "Unnamed user",
      clockedIn: false,
      location: null,
      totalPayableCents: null,
      totalPayableDisplay: null,
      attentionCount: 0,
    });
  });
});

describe("buildCompanyTotals", () => {
  it("sums hours and payable, counts unset rates and excluded open sessions", () => {
    const d = detailed([
      {
        id: "u1",
        name: "Ann",
        pay: computed({
          days: [day("2026-06-01", { regularMinutes: 480, regularCents: 16000 })],
          excludedOpenSessionCount: 1,
        }),
      },
      { id: "u2", name: "Bo", pay: rateUnset({ totalRegularMinutes: 120, excludedOpenSessionCount: 1 }) },
    ]);

    expect(buildCompanyTotals(d)).toEqual({
      totalClockedMinutes: 600,
      totalPayableCents: 16000,
      totalPayableDisplay: "$160.00",
      unsetRateCount: 1,
      excludedOpenSessionCount: 2,
    });
  });
});

// --- service orchestration ------------------------------------------------

function makeService(over: Partial<ReportServiceDeps> = {}) {
  const deps: ReportServiceDeps = {
    listActiveUsersPeriodPay: vi.fn(async () => detailed([])),
    computeUserPeriodPayForUser: vi.fn(async () => computed({ days: [] })),
    listPeriodIntervals: vi.fn(async () => []),
    listUserSessions: vi.fn(async () => []),
    listOpenSessions: vi.fn(async () => []),
    listPendingOvertime: vi.fn(async () => []),
    listUserNames: vi.fn(async () => []),
    getTimeZone: () => TZ,
    getOvertimeThreshold: () => 480,
    ...over,
  };
  return { deps, service: createReportService(deps) };
}

describe("getTeamDashboard", () => {
  it("excludes ADMIN-role users from the team, totals and charts", async () => {
    const d = detailed([
      {
        id: "emp",
        name: "Ann",
        role: "EMPLOYEE",
        pay: computed({ days: [day("2026-06-01", { regularMinutes: 480, regularCents: 16000 })] }),
      },
      { id: "admin", name: "Admin", role: "ADMIN", pay: rateUnset({ totalRegularMinutes: 0 }) },
    ]);
    const { service } = makeService({ listActiveUsersPeriodPay: vi.fn(async () => d) });

    const dash = await service.getTeamDashboard("2026-06-01", "2026-06-30");
    expect(dash.team.map((r) => r.name)).toEqual(["Ann"]);
    // The admin does not count as a rate-unset employee in the company totals.
    expect(dash.totals.unsetRateCount).toBe(0);
    expect(dash.totals.totalPayableCents).toBe(16000);
  });
});

describe("getAttentionQueue", () => {
  it("reports overtime minutes over threshold and lists period edited intervals only", async () => {
    const pending: OvertimeApprovalRecord[] = [
      {
        id: "ot1",
        userId: "u1",
        workDate: "2026-06-01",
        totalMinutes: 570, // 9.5h → 90 min overtime
        status: "PENDING",
        reviewedById: null,
        reviewedAt: null,
        note: null,
      },
    ];
    const intervals = [
      interval("u1", issueTask(1, "Edited one"), "2026-06-02T13:00:00Z", "2026-06-02T15:00:00Z", {
        id: "e1",
        manual: true,
      }),
      interval("u1", issueTask(2, "Not edited"), "2026-06-02T15:00:00Z", "2026-06-02T16:00:00Z", {
        id: "e2",
        manual: false,
      }),
    ];
    const { service } = makeService({
      listPendingOvertime: vi.fn(async () => pending),
      listPeriodIntervals: vi.fn(async () => intervals),
      listUserNames: vi.fn(async () => [{ id: "u1", name: "Ann" }]),
    });

    const q = await service.getAttentionQueue("2026-06-01", "2026-06-30");
    expect(q.overtimeItems).toEqual([
      { id: "ot1", userName: "Ann", workDate: "2026-06-01", totalMinutes: 570, overtimeMinutes: 90 },
    ]);
    // Only the manually-edited interval is surfaced.
    expect(q.editedIntervals).toHaveLength(1);
    expect(q.editedIntervals[0]).toMatchObject({ intervalId: "e1", userName: "Ann", label: "#1 Edited one" });
  });
});

describe("getEmployeeDetail", () => {
  it("builds day rows with receipts when a rate is set", async () => {
    const pay = computed({
      days: [day("2026-06-01", { regularMinutes: 540, overtimeMinutes: 60, regularCents: 18000, overtimeCents: 2000, overtimePayable: true, approvalStatus: "APPROVED" })],
    });
    const intervals = [
      interval("u1", issueTask(7, "Build report"), "2026-06-01T13:00:00Z", "2026-06-01T16:00:00Z", { id: "r1", manual: true }),
    ];
    const { service } = makeService({
      computeUserPeriodPayForUser: vi.fn(async () => pay),
      listPeriodIntervals: vi.fn(async () => intervals),
      // Two sessions on the day → In is the first clock-in, Out the last.
      listUserSessions: vi.fn(async () => [
        { clockIn: new Date("2026-06-01T13:00:00Z"), clockOut: new Date("2026-06-01T17:00:00Z") },
        { clockIn: new Date("2026-06-01T18:00:00Z"), clockOut: new Date("2026-06-01T23:30:00Z") },
      ]),
      listUserNames: vi.fn(async () => [{ id: "u1", name: "Ann" }]),
    });

    const detail = await service.getEmployeeDetail("u1", "2026-06-01", "2026-06-30");
    expect(detail.name).toBe("Ann");
    expect(detail.rateDisplay).toBe("$20.00/hr");
    expect(detail.days).toHaveLength(1);
    const d0 = detail.days![0];
    expect(d0.over8h).toBe(true); // 600 clocked > 480
    expect(d0.overtimePayable).toBe(true);
    expect(d0.clockInLabel).toBe("09:00"); // 13:00Z → 09:00 EDT (first session)
    expect(d0.clockOutLabel).toBe("19:30"); // 23:30Z → 19:30 EDT (last session)
    expect(d0.sessionCount).toBe(2);
    expect(d0.tasks).toHaveLength(1);
    expect(d0.tasks[0]).toMatchObject({ label: "#7 Build report", endedAtIsManual: true });
  });

  it("returns null day rows but keeps receipts when the rate is unset", async () => {
    const { service } = makeService({
      computeUserPeriodPayForUser: vi.fn(async () => rateUnset({ totalRegularMinutes: 120 })),
      listPeriodIntervals: vi.fn(async () => [
        interval("u1", FREE_TASK, "2026-06-01T13:00:00Z", "2026-06-01T15:00:00Z", { id: "r1" }),
      ]),
      listUserNames: vi.fn(async () => [{ id: "u1", name: "Ann" }]),
    });

    const detail = await service.getEmployeeDetail("u1", "2026-06-01", "2026-06-30");
    expect(detail.rateSet).toBe(false);
    expect(detail.rateDisplay).toBeNull();
    expect(detail.totalPayableDisplay).toBeNull();
    expect(detail.days).toBeNull();
    expect(detail.receiptsByDate).toHaveLength(1);
    expect(detail.receiptsByDate[0].tasks[0].label).toBe("Sprint planning");
  });
});
