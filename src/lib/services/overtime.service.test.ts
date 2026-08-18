import { describe, expect, it, vi } from "vitest";
import { workDateFor } from "@/lib/time";
import { OvertimeAlreadyReviewedError, OvertimeNotFoundError } from "./errors";
import { createOvertimeService } from "./overtime.service";
import type {
  OvertimeApprovalRecord,
  TxRepos,
  UnitOfWork,
  WorkSessionRecord,
} from "./ports";

const TZ = "America/Toronto";

function session(
  userId: string,
  clockIn: string,
  clockOut: string | null,
  id = `ws_${clockIn}`,
): WorkSessionRecord {
  return {
    id,
    userId,
    clockIn: new Date(clockIn),
    clockOut: clockOut ? new Date(clockOut) : null,
    location: "OFFICE",
  };
}

function approval(over: Partial<OvertimeApprovalRecord> = {}): OvertimeApprovalRecord {
  return {
    id: "ot_1",
    userId: "user_1",
    workDate: "2026-06-01",
    totalMinutes: 500,
    status: "PENDING",
    reviewedById: null,
    reviewedAt: null,
    note: null,
    ...over,
  };
}

interface Options {
  sessions?: WorkSessionRecord[];
  existingForDate?: OvertimeApprovalRecord | null;
  existingById?: OvertimeApprovalRecord | null;
  pending?: OvertimeApprovalRecord[];
  userIds?: string[];
}

function makeService(options: Options = {}) {
  const sessionList = options.sessions ?? [];
  const sessions = {
    findByUserWithClockInBetween: vi.fn(
      async (userId: string, start: Date, end: Date) =>
        sessionList.filter(
          (s) =>
            s.userId === userId &&
            s.clockIn.getTime() >= start.getTime() &&
            s.clockIn.getTime() < end.getTime(),
        ),
    ),
  };

  const overtime = {
    findByUserAndDate: vi.fn(async () => options.existingForDate ?? null),
    create: vi.fn(async (data: { userId: string; workDate: string; totalMinutes: number }) =>
      approval({ id: "ot_new", ...data, status: "PENDING" }),
    ),
    updateTotalMinutes: vi.fn(async (id: string, totalMinutes: number) =>
      approval({ ...(options.existingForDate ?? approval()), id, totalMinutes }),
    ),
    findById: vi.fn(async () => options.existingById ?? null),
    review: vi.fn(
      async (
        id: string,
        review: { status: "APPROVED" | "REJECTED"; reviewedById: string; reviewedAt: Date; note?: string },
      ) =>
        approval({
          ...(options.existingById ?? approval()),
          id,
          status: review.status,
          reviewedById: review.reviewedById,
          reviewedAt: review.reviewedAt,
          note: review.note ?? null,
        }),
    ),
    listPending: vi.fn(async () => options.pending ?? []),
  };

  const users = { listAllIds: vi.fn(async () => options.userIds ?? []) };
  const audit = { append: vi.fn(async () => undefined) };
  const uow: UnitOfWork = {
    run: vi.fn(async (fn: (tx: TxRepos) => Promise<unknown>) =>
      fn({ overtime, audit } as unknown as TxRepos),
    ) as UnitOfWork["run"],
  };

  const service = createOvertimeService({
    sessions,
    overtime,
    users,
    uow,
    getTimeZone: () => TZ,
    getOvertimeThreshold: () => 480,
  });
  return { sessions, overtime, users, audit, uow, service };
}

// A fixed "now" well after every test day, so evaluated days count as completed.
const NOW = new Date("2026-07-17T12:00:00Z");

describe("evaluateDay — thresholds", () => {
  it("creates no record for exactly 8h", async () => {
    // 2026-06-01 09:00–17:00 EDT = 13:00Z–21:00Z = 480 min.
    const f = makeService({
      sessions: [session("user_1", "2026-06-01T13:00:00Z", "2026-06-01T21:00:00Z")],
    });

    const result = await f.service.evaluateDay("user_1", "2026-06-01", NOW);

    expect(result.totalMinutes).toBe(480);
    expect(result.outcome).toBe("no-overtime");
    expect(f.overtime.create).not.toHaveBeenCalled();
  });

  it("creates a PENDING record with the total for 8h1m", async () => {
    const f = makeService({
      sessions: [session("user_1", "2026-06-01T13:00:00Z", "2026-06-01T21:01:00Z")],
    });

    const result = await f.service.evaluateDay("user_1", "2026-06-01", NOW);

    expect(result.totalMinutes).toBe(481);
    expect(result.overtimeMinutes).toBe(1);
    expect(result.outcome).toBe("created");
    expect(f.overtime.create).toHaveBeenCalledExactlyOnceWith({
      userId: "user_1",
      workDate: "2026-06-01",
      totalMinutes: 481,
    });
  });

  it("sums multiple sessions on the day into a single record", async () => {
    const f = makeService({
      sessions: [
        session("user_1", "2026-06-01T13:00:00Z", "2026-06-01T18:00:00Z", "a"), // 5h
        session("user_1", "2026-06-01T19:00:00Z", "2026-06-01T23:00:00Z", "b"), // 4h
      ],
    });

    const result = await f.service.evaluateDay("user_1", "2026-06-01", NOW);

    expect(result.totalMinutes).toBe(540);
    expect(f.overtime.create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ totalMinutes: 540 }),
    );
  });
});

describe("evaluateDay — existing records", () => {
  it("updates the total of an existing PENDING record", async () => {
    const f = makeService({
      sessions: [session("user_1", "2026-06-01T13:00:00Z", "2026-06-01T22:00:00Z")], // 9h
      existingForDate: approval({ id: "ot_x", status: "PENDING", totalMinutes: 500 }),
    });

    const result = await f.service.evaluateDay("user_1", "2026-06-01", NOW);

    expect(result.outcome).toBe("updated");
    expect(f.overtime.updateTotalMinutes).toHaveBeenCalledExactlyOnceWith("ot_x", 540);
    expect(f.overtime.create).not.toHaveBeenCalled();
  });

  it("never overwrites an already-decided (APPROVED/REJECTED) record", async () => {
    const f = makeService({
      sessions: [session("user_1", "2026-06-01T13:00:00Z", "2026-06-01T23:00:00Z")], // 10h
      existingForDate: approval({ status: "APPROVED" }),
    });

    const result = await f.service.evaluateDay("user_1", "2026-06-01", NOW);

    expect(result.outcome).toBe("skipped-decided");
    expect(f.overtime.create).not.toHaveBeenCalled();
    expect(f.overtime.updateTotalMinutes).not.toHaveBeenCalled();
  });
});

describe("evaluateDay — day attribution (midnight-spanning)", () => {
  // 2026-01-05 (EST, UTC-5): a shift 23:00 Mon → 02:00 Tue.
  // 23:00 EST Jan 5 = 2026-01-06T04:00Z; 02:00 EST Jan 6 = 2026-01-06T07:00Z (3h).
  const overnight = session("user_1", "2026-01-06T04:00:00Z", "2026-01-06T07:00:00Z");

  it("attributes the whole session to the clockIn's day (Monday)", async () => {
    const f = makeService({ sessions: [overnight] });
    const result = await f.service.evaluateDay("user_1", "2026-01-05", NOW);
    expect(result.totalMinutes).toBe(180); // all 3h land on Monday
  });

  it("does not count that session toward the next day (Tuesday)", async () => {
    const f = makeService({ sessions: [overnight] });
    const result = await f.service.evaluateDay("user_1", "2026-01-06", NOW);
    expect(result.totalMinutes).toBe(0);
  });
});

describe("evaluateDay — DST spring-forward (true elapsed, not wall-clock)", () => {
  it("counts real elapsed minutes across the 2025-03-09 gap", async () => {
    // 01:30 EST (06:30Z) → 11:30 EDT (15:30Z). Wall clock reads 10h; the clocks
    // jumped 02:00→03:00, so only 9h (540 min) actually elapsed.
    const f = makeService({
      sessions: [session("user_1", "2025-03-09T06:30:00Z", "2025-03-09T15:30:00Z")],
    });

    const result = await f.service.evaluateDay("user_1", "2025-03-09", NOW);

    expect(result.totalMinutes).toBe(540); // NOT 600
    expect(result.overtimeMinutes).toBe(60);
    expect(f.overtime.create).toHaveBeenCalledExactlyOnceWith({
      userId: "user_1",
      workDate: "2025-03-09",
      totalMinutes: 540,
    });
  });
});

describe("evaluateDay — open session / incomplete day", () => {
  it("values an open session at now but does not persist an incomplete day", async () => {
    const now = new Date("2026-07-17T18:00:00Z"); // 14:00 EDT
    const workDate = workDateFor(now, TZ); // "2026-07-17" (today)
    // Open session started 9h earlier today, still running.
    const f = makeService({
      sessions: [session("user_1", "2026-07-17T09:00:00Z", null)],
    });

    const result = await f.service.evaluateDay("user_1", workDate, now);

    expect(result.totalMinutes).toBe(540); // provisional, using now
    expect(result.completedDay).toBe(false);
    expect(result.outcome).toBe("not-persisted-incomplete-day");
    expect(f.overtime.create).not.toHaveBeenCalled();
  });
});

describe("evaluateDayForAllUsers", () => {
  it("evaluates every user id returned by the directory", async () => {
    const f = makeService({ userIds: ["u1", "u2"] });

    const results = await f.service.evaluateDayForAllUsers("2026-06-01", NOW);

    expect(f.users.listAllIds).toHaveBeenCalledOnce();
    expect(results.map((r) => r.userId)).toEqual(["u1", "u2"]);
    expect(results.every((r) => r.outcome === "no-overtime")).toBe(true);
  });
});

describe("reviewOvertime", () => {
  it("approves a pending record, stamping fields and writing an audit row", async () => {
    const now = new Date("2026-07-18T15:00:00Z");
    const f = makeService({ existingById: approval({ id: "ot_9", status: "PENDING" }) });

    const updated = await f.service.reviewOvertime("ot_9", "admin_1", "APPROVED", "ok", now);

    expect(f.overtime.review).toHaveBeenCalledExactlyOnceWith("ot_9", {
      status: "APPROVED",
      reviewedById: "admin_1",
      reviewedAt: now,
      note: "ok",
    });
    expect(f.audit.append).toHaveBeenCalledExactlyOnceWith({
      entityType: "OvertimeApproval",
      entityId: "ot_9",
      action: "UPDATE",
      actorId: "admin_1",
      changes: { before: { status: "PENDING" }, after: { status: "APPROVED", note: "ok" } },
    });
    expect(updated.status).toBe("APPROVED");
    expect(updated.reviewedById).toBe("admin_1");
  });

  it("rejects a pending record", async () => {
    const f = makeService({ existingById: approval({ id: "ot_9", status: "PENDING" }) });

    const updated = await f.service.reviewOvertime("ot_9", "admin_1", "REJECTED", undefined);

    expect(updated.status).toBe("REJECTED");
    expect(f.audit.append).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        changes: { before: { status: "PENDING" }, after: { status: "REJECTED", note: null } },
      }),
    );
  });

  it("throws OvertimeNotFoundError for an unknown id", async () => {
    const f = makeService({ existingById: null });
    await expect(
      f.service.reviewOvertime("missing", "admin_1", "APPROVED", undefined),
    ).rejects.toBeInstanceOf(OvertimeNotFoundError);
  });

  it("throws when re-reviewing an already-decided record", async () => {
    const f = makeService({ existingById: approval({ id: "ot_9", status: "APPROVED" }) });

    await expect(
      f.service.reviewOvertime("ot_9", "admin_1", "REJECTED", undefined),
    ).rejects.toBeInstanceOf(OvertimeAlreadyReviewedError);
    expect(f.overtime.review).not.toHaveBeenCalled();
    expect(f.audit.append).not.toHaveBeenCalled();
  });
});

describe("listPendingOvertime", () => {
  it("returns the pending queue from the repository", async () => {
    const pending = [approval({ id: "ot_1" }), approval({ id: "ot_2" })];
    const f = makeService({ pending });

    await expect(f.service.listPendingOvertime()).resolves.toEqual(pending);
  });
});
