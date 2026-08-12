import { describe, expect, it, vi } from "vitest";
import {
  AlreadyRunningIntervalError,
  ForbiddenError,
  IntervalNotFoundError,
  IntervalOutsideSessionError,
  IntervalOverlapError,
  IntervalStillRunningError,
  InvalidClockOutError,
  InvalidIntervalEndError,
  NoRunningIntervalError,
  NotClockedInError,
  SessionNotFoundError,
  SessionOverlapError,
  SessionStillOpenError,
  TaskArchivedError,
  TaskNotFoundError,
} from "./errors";
import type {
  AuditEntry,
  NewInterval,
  NewTask,
  OvertimeRepository,
  PayScheduleRepository,
  SessionRepository,
  TaskRecord,
  TxRepos,
  UnitOfWork,
  UserRepository,
  WorkIntervalRecord,
  WorkSessionRecord,
} from "./ports";
import type { Caller } from "./authz";
import { createWorkService } from "./work.service";

const NOW = new Date("2026-07-17T14:00:00Z");
const EARLIER = new Date("2026-07-17T09:00:00Z");

const EMPLOYEE: Caller = { id: "user_1", role: "EMPLOYEE" };
const ADMIN: Caller = { id: "admin_1", role: "ADMIN" };

function makeOpenSession(): WorkSessionRecord {
  return {
    id: "ws_1",
    userId: "user_1",
    clockIn: EARLIER,
    clockOut: null,
    location: "HOME",
  };
}

function makeTask(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: "task_1",
    userId: "user_1",
    kind: "FREE_TEXT",
    githubRepo: null,
    githubIssueNumber: null,
    githubIssueTitle: null,
    githubIssueUrl: null,
    description: "write tests",
    status: "ACTIVE",
    ...overrides,
  };
}

function makeInterval(overrides: Partial<WorkIntervalRecord> = {}): WorkIntervalRecord {
  return {
    id: "wi_1",
    userId: "user_1",
    taskId: "task_1",
    workSessionId: "ws_1",
    startedAt: EARLIER,
    endedAt: null,
    endedAtIsManual: false,
    ...overrides,
  };
}

interface FakeOptions {
  openSession?: WorkSessionRecord | null;
  runningInterval?: WorkIntervalRecord | null;
  taskById?: TaskRecord | null;
  intervalById?: WorkIntervalRecord | null;
  cachedIssue?: { title: string; url: string } | null;
  /** Parent session for editFinishTime's bounds check. */
  parentSession?: WorkSessionRecord | null;
  /** Candidates returned to editFinishTime's overlap check. */
  overlapCandidates?: WorkIntervalRecord[];
  /** Intervals returned by findBySession (editSessionTimes containment check). */
  sessionIntervals?: WorkIntervalRecord[];
  /** Candidates returned to editSessionTimes' session-overlap check. */
  sessionOverlapCandidates?: WorkSessionRecord[];
}

// A wide-open parent session (no clock-out) so edit-finish tests pass the bounds
// check unless they configure their own parentSession.
const WIDE_SESSION: WorkSessionRecord = {
  id: "ws_1",
  userId: "user_1",
  clockIn: new Date("2026-07-17T00:00:00Z"),
  clockOut: null,
  location: "OFFICE",
};

/**
 * In-memory fakes. The unit of work forwards to the same repo objects but is
 * a spy, so tests can assert what ran inside vs. outside the transaction.
 */
function makeFakes(options: FakeOptions = {}) {
  const sessions = {
    findOpenSession: vi.fn(async () => options.openSession ?? null),
    createSession: vi.fn(),
    closeSession: vi.fn(),
    getSessionById: vi.fn(
      async (): Promise<WorkSessionRecord | null> => options.parentSession ?? WIDE_SESSION,
    ),
    updateTimes: vi.fn(async (id: string, clockIn: Date, clockOut: Date) => ({
      ...(options.parentSession ?? WIDE_SESSION),
      id,
      clockIn,
      clockOut,
    })),
    findOverlapCandidatesForUser: vi.fn(async () => options.sessionOverlapCandidates ?? []),
  } satisfies SessionRepository;

  const tasks = {
    create: vi.fn(async (data: NewTask) =>
      makeTask({
        id: "task_new",
        userId: data.userId,
        kind: data.kind,
        description: data.description ?? null,
        githubRepo: data.githubRepo ?? null,
        githubIssueNumber: data.githubIssueNumber ?? null,
        githubIssueTitle: data.githubIssueTitle ?? null,
        githubIssueUrl: data.githubIssueUrl ?? null,
      }),
    ),
    findById: vi.fn(async () => options.taskById ?? null),
    findByUser: vi.fn(async () => [makeTask()]),
    softDelete: vi.fn(),
  };

  const intervals = {
    findRunningForUser: vi.fn(async () => options.runningInterval ?? null),
    create: vi.fn(async (data: NewInterval) =>
      makeInterval({ id: "wi_new", ...data, endedAt: null }),
    ),
    endInterval: vi.fn(async (id: string, endedAt: Date, isManual: boolean) =>
      makeInterval({
        ...(options.intervalById ?? options.runningInterval ?? makeInterval()),
        id,
        endedAt,
        endedAtIsManual: isManual,
      }),
    ),
    updateTimes: vi.fn(
      async (id: string, startedAt: Date, endedAt: Date, isManual: boolean) =>
        makeInterval({
          ...(options.intervalById ?? makeInterval()),
          id,
          startedAt,
          endedAt,
          endedAtIsManual: isManual,
        }),
    ),
    findById: vi.fn(async () => options.intervalById ?? null),
    findBySession: vi.fn(async () => options.sessionIntervals ?? []),
    softDelete: vi.fn(),
    closeRunningIntervalsForUser: vi.fn(async () => 0),
    findOverlapCandidates: vi.fn(async () => options.overlapCandidates ?? []),
  };

  const audit = {
    append: vi.fn<(entry: AuditEntry) => Promise<void>>(async () => undefined),
  };

  const issueCache = {
    findOpen: vi.fn<
      (repo: string, issueNumber: number) => Promise<{ title: string; url: string } | null>
    >(async () => options.cachedIssue ?? null),
  };

  // vi.fn cannot carry the generic signature, hence the cast; the raw mock is
  // returned separately for call-order assertions.
  const uowRun = vi.fn(async (fn: (tx: TxRepos) => Promise<unknown>) =>
    fn({
      sessions,
      tasks,
      intervals,
      audit,
      users: {} as UserRepository,
      overtime: {} as OvertimeRepository,
      paySchedule: {} as PayScheduleRepository,
    }),
  );
  const uow: UnitOfWork = { run: uowRun as UnitOfWork["run"] };

  const service = createWorkService({ sessions, tasks, intervals, uow, issueCache });
  return { sessions, tasks, intervals, audit, issueCache, uow, uowRun, service };
}

describe("startWork", () => {
  it("rejects when the user is not clocked in, before any write", async () => {
    const f = makeFakes({ openSession: null });

    await expect(
      f.service.startWork(EMPLOYEE, { kind: "FREE_TEXT", description: "x" }, NOW),
    ).rejects.toBeInstanceOf(NotClockedInError);
    expect(f.tasks.create).not.toHaveBeenCalled();
    expect(f.intervals.create).not.toHaveBeenCalled();
    expect(f.uow.run).not.toHaveBeenCalled();
  });

  it("rejects when an interval is already running, before any write", async () => {
    const f = makeFakes({
      openSession: makeOpenSession(),
      runningInterval: makeInterval(),
    });

    await expect(
      f.service.startWork(EMPLOYEE, { kind: "FREE_TEXT", description: "x" }, NOW),
    ).rejects.toBeInstanceOf(AlreadyRunningIntervalError);
    expect(f.tasks.create).not.toHaveBeenCalled();
    expect(f.intervals.create).not.toHaveBeenCalled();
    expect(f.uow.run).not.toHaveBeenCalled();
  });

  it("creates a task and an interval on the happy path (free text)", async () => {
    const f = makeFakes({ openSession: makeOpenSession() });

    const result = await f.service.startWork(
      EMPLOYEE,
      { kind: "FREE_TEXT", description: "quarterly report" },
      NOW,
    );

    expect(f.tasks.create).toHaveBeenCalledExactlyOnceWith({
      userId: "user_1",
      kind: "FREE_TEXT",
      description: "quarterly report",
    });
    expect(f.intervals.create).toHaveBeenCalledExactlyOnceWith({
      userId: "user_1",
      taskId: "task_new",
      workSessionId: "ws_1",
      startedAt: NOW,
    });
    expect(f.uow.run).toHaveBeenCalledTimes(1);
    expect(result.task.id).toBe("task_new");
    expect(result.interval).toMatchObject({
      taskId: "task_new",
      workSessionId: "ws_1",
      startedAt: NOW,
      endedAt: null,
    });
  });

  it("stores GitHub issue metadata as passed in (no fetching)", async () => {
    const f = makeFakes({ openSession: makeOpenSession() });

    await f.service.startWork(
      EMPLOYEE,
      {
        kind: "GITHUB_ISSUE",
        githubRepo: "example-org/app",
        githubIssueNumber: 42,
        githubIssueTitle: "Fix the flux capacitor",
        githubIssueUrl: "https://github.com/example-org/app/issues/42",
      },
      NOW,
    );

    expect(f.tasks.create).toHaveBeenCalledExactlyOnceWith({
      userId: "user_1",
      kind: "GITHUB_ISSUE",
      githubRepo: "example-org/app",
      githubIssueNumber: 42,
      githubIssueTitle: "Fix the flux capacitor",
      githubIssueUrl: "https://github.com/example-org/app/issues/42",
    });
  });

  it("freezes the cached issue's current title/url onto the task when cached", async () => {
    const f = makeFakes({
      openSession: makeOpenSession(),
      cachedIssue: {
        title: "Authoritative cached title",
        url: "https://github.com/example-org/app/issues/42",
      },
    });

    await f.service.startWork(
      EMPLOYEE,
      {
        kind: "GITHUB_ISSUE",
        githubRepo: "example-org/app",
        githubIssueNumber: 42,
        githubIssueTitle: "Stale client-supplied title",
        githubIssueUrl: "https://example.com/stale",
      },
      NOW,
    );

    expect(f.issueCache.findOpen).toHaveBeenCalledExactlyOnceWith(
      "example-org/app",
      42,
    );
    expect(f.tasks.create).toHaveBeenCalledExactlyOnceWith({
      userId: "user_1",
      kind: "GITHUB_ISSUE",
      githubRepo: "example-org/app",
      githubIssueNumber: 42,
      // Cached values win over the client-supplied ones.
      githubIssueTitle: "Authoritative cached title",
      githubIssueUrl: "https://github.com/example-org/app/issues/42",
    });
  });

  it("falls back to supplied metadata on a cache miss (never blocks work)", async () => {
    const f = makeFakes({ openSession: makeOpenSession(), cachedIssue: null });

    await f.service.startWork(
      EMPLOYEE,
      {
        kind: "GITHUB_ISSUE",
        githubRepo: "example-org/app",
        githubIssueNumber: 99,
        githubIssueTitle: "Only source of truth",
        githubIssueUrl: "https://github.com/example-org/app/issues/99",
      },
      NOW,
    );

    expect(f.issueCache.findOpen).toHaveBeenCalledExactlyOnceWith(
      "example-org/app",
      99,
    );
    expect(f.tasks.create).toHaveBeenCalledExactlyOnceWith({
      userId: "user_1",
      kind: "GITHUB_ISSUE",
      githubRepo: "example-org/app",
      githubIssueNumber: 99,
      githubIssueTitle: "Only source of truth",
      githubIssueUrl: "https://github.com/example-org/app/issues/99",
    });
  });

  it("resumes an existing task without creating a new one", async () => {
    const existing = makeTask({ id: "task_9", status: "COMPLETED" });
    const f = makeFakes({ openSession: makeOpenSession(), taskById: existing });

    const result = await f.service.startWork(EMPLOYEE, { existingTaskId: "task_9" }, NOW);

    expect(f.tasks.create).not.toHaveBeenCalled();
    expect(f.intervals.create).toHaveBeenCalledExactlyOnceWith({
      userId: "user_1",
      taskId: "task_9",
      workSessionId: "ws_1",
      startedAt: NOW,
    });
    expect(result.task).toBe(existing);
  });

  it("rejects resuming a task that does not exist", async () => {
    const f = makeFakes({ openSession: makeOpenSession(), taskById: null });

    await expect(
      f.service.startWork(EMPLOYEE, { existingTaskId: "task_missing" }, NOW),
    ).rejects.toBeInstanceOf(TaskNotFoundError);
    expect(f.intervals.create).not.toHaveBeenCalled();
  });

  it("rejects an EMPLOYEE resuming another user's task (403)", async () => {
    const f = makeFakes({
      openSession: makeOpenSession(),
      taskById: makeTask({ userId: "someone_else" }),
    });

    await expect(
      f.service.startWork(EMPLOYEE, { existingTaskId: "task_1" }, NOW),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(f.intervals.create).not.toHaveBeenCalled();
  });

  it("lets an ADMIN resume another user's task (interval logged against the admin)", async () => {
    const f = makeFakes({
      openSession: makeOpenSession(),
      taskById: makeTask({ id: "task_7", userId: "someone_else" }),
    });

    const result = await f.service.startWork(ADMIN, { existingTaskId: "task_7" }, NOW);

    expect(f.intervals.create).toHaveBeenCalledExactlyOnceWith({
      userId: "admin_1", // the caller, not the task owner
      taskId: "task_7",
      workSessionId: "ws_1",
      startedAt: NOW,
    });
    expect(result.task.userId).toBe("someone_else");
  });

  it("rejects resuming an archived task", async () => {
    const f = makeFakes({
      openSession: makeOpenSession(),
      taskById: makeTask({ status: "ARCHIVED" }),
    });

    await expect(
      f.service.startWork(EMPLOYEE, { existingTaskId: "task_1" }, NOW),
    ).rejects.toBeInstanceOf(TaskArchivedError);
    expect(f.intervals.create).not.toHaveBeenCalled();
  });

  it("creates the task and interval inside a single unit of work", async () => {
    const f = makeFakes({ openSession: makeOpenSession() });

    await f.service.startWork(EMPLOYEE, { kind: "FREE_TEXT", description: "x" }, NOW);

    expect(f.uow.run).toHaveBeenCalledTimes(1);
    // Both writes happened after the transaction opened.
    const uowCallOrder = f.uowRun.mock.invocationCallOrder[0];
    expect(f.tasks.create.mock.invocationCallOrder[0]).toBeGreaterThan(uowCallOrder);
    expect(f.intervals.create.mock.invocationCallOrder[0]).toBeGreaterThan(uowCallOrder);
  });
});

describe("finishWork", () => {
  it("rejects when nothing is running", async () => {
    const f = makeFakes({ runningInterval: null });

    await expect(f.service.finishWork("user_1", NOW)).rejects.toBeInstanceOf(
      NoRunningIntervalError,
    );
    expect(f.intervals.endInterval).not.toHaveBeenCalled();
  });

  it("rejects when now equals startedAt", async () => {
    const f = makeFakes({ runningInterval: makeInterval({ startedAt: NOW }) });

    await expect(
      f.service.finishWork("user_1", new Date(NOW.getTime())),
    ).rejects.toBeInstanceOf(InvalidIntervalEndError);
    expect(f.intervals.endInterval).not.toHaveBeenCalled();
  });

  it("rejects when now is before startedAt", async () => {
    const f = makeFakes({ runningInterval: makeInterval({ startedAt: NOW }) });

    await expect(f.service.finishWork("user_1", EARLIER)).rejects.toBeInstanceOf(
      InvalidIntervalEndError,
    );
  });

  it("ends the running interval at now, system-set", async () => {
    const f = makeFakes({ runningInterval: makeInterval({ id: "wi_5" }) });

    const interval = await f.service.finishWork("user_1", NOW);

    expect(f.intervals.endInterval).toHaveBeenCalledExactlyOnceWith("wi_5", NOW, false);
    expect(interval.endedAt).toEqual(NOW);
    expect(interval.endedAtIsManual).toBe(false);
  });
});

describe("editFinishTime", () => {
  const ORIGINAL_END = new Date("2026-07-17T10:00:00Z");
  const NEW_END = new Date("2026-07-17T11:30:00Z");

  function endedInterval(overrides: Partial<WorkIntervalRecord> = {}) {
    return makeInterval({ endedAt: ORIGINAL_END, endedAtIsManual: false, ...overrides });
  }

  it("rejects an interval that does not exist", async () => {
    const f = makeFakes({ intervalById: null });

    await expect(
      f.service.editFinishTime(EMPLOYEE, "wi_missing", NEW_END),
    ).rejects.toBeInstanceOf(IntervalNotFoundError);
  });

  it("rejects an EMPLOYEE editing another user's interval (403)", async () => {
    const f = makeFakes({ intervalById: endedInterval({ userId: "someone_else" }) });

    await expect(
      f.service.editFinishTime(EMPLOYEE, "wi_1", NEW_END),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(f.intervals.endInterval).not.toHaveBeenCalled();
    expect(f.audit.append).not.toHaveBeenCalled();
  });

  it("lets an ADMIN edit another user's interval, recording the admin as actor", async () => {
    const f = makeFakes({
      intervalById: endedInterval({ id: "wi_5", userId: "someone_else" }),
    });

    const interval = await f.service.editFinishTime(ADMIN, "wi_5", NEW_END);

    expect(f.intervals.endInterval).toHaveBeenCalledExactlyOnceWith("wi_5", NEW_END, true);
    expect(f.audit.append).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        entityType: "WorkInterval",
        entityId: "wi_5",
        action: "OVERRIDE",
        actorId: "admin_1",
      }),
    );
    expect(interval.endedAtIsManual).toBe(true);
  });

  it("rejects a still-running interval — that path is finishWork's", async () => {
    const f = makeFakes({ intervalById: makeInterval({ endedAt: null }) });

    await expect(
      f.service.editFinishTime(EMPLOYEE, "wi_1", NEW_END),
    ).rejects.toBeInstanceOf(IntervalStillRunningError);
    expect(f.intervals.endInterval).not.toHaveBeenCalled();
  });

  it("rejects newEndedAt at or before startedAt", async () => {
    const f = makeFakes({ intervalById: endedInterval({ startedAt: NEW_END }) });

    await expect(
      f.service.editFinishTime(EMPLOYEE, "wi_1", NEW_END),
    ).rejects.toBeInstanceOf(InvalidIntervalEndError);
    expect(f.intervals.endInterval).not.toHaveBeenCalled();
    expect(f.audit.append).not.toHaveBeenCalled();
  });

  it("sets the new finish time with endedAtIsManual = true", async () => {
    const f = makeFakes({ intervalById: endedInterval({ id: "wi_8" }) });

    const interval = await f.service.editFinishTime(EMPLOYEE, "wi_8", NEW_END);

    expect(f.intervals.endInterval).toHaveBeenCalledExactlyOnceWith("wi_8", NEW_END, true);
    expect(interval.endedAtIsManual).toBe(true);
    expect(interval.endedAt).toEqual(NEW_END);
  });

  it("appends exactly one OVERRIDE audit row with correct before/after", async () => {
    const f = makeFakes({ intervalById: endedInterval({ id: "wi_8" }) });

    await f.service.editFinishTime(ADMIN, "wi_8", NEW_END);

    expect(f.audit.append).toHaveBeenCalledExactlyOnceWith({
      entityType: "WorkInterval",
      entityId: "wi_8",
      action: "OVERRIDE",
      actorId: "admin_1",
      changes: {
        before: { endedAt: ORIGINAL_END.toISOString() },
        after: { endedAt: NEW_END.toISOString() },
      },
    });
  });

  it("rolls back the interval edit when the audit append fails (atomicity)", async () => {
    // Stateful fake: the interval edit mutates `state`; the unit of work
    // snapshots it and restores on failure, mimicking a DB rollback. If the
    // service performed the edit outside uow.run, the mutation would survive.
    let state = endedInterval({ id: "wi_8" });
    const f = makeFakes({});
    f.intervals.findById.mockImplementation(async () => state);
    f.intervals.endInterval.mockImplementation(
      async (id: string, endedAt: Date, isManual: boolean) => {
        state = { ...state, endedAt, endedAtIsManual: isManual };
        return state;
      },
    );
    f.audit.append.mockRejectedValue(new Error("audit table unavailable"));
    const uow: UnitOfWork = {
      run: async (fn) => {
        const snapshot = { ...state };
        try {
          return await fn({
            sessions: f.sessions,
            tasks: f.tasks,
            intervals: f.intervals,
            audit: f.audit,
            users: {} as UserRepository,
            overtime: {} as OvertimeRepository,
            paySchedule: {} as PayScheduleRepository,
          });
        } catch (error) {
          state = snapshot; // rollback
          throw error;
        }
      },
    };
    const service = createWorkService({
      sessions: f.sessions,
      tasks: f.tasks,
      intervals: f.intervals,
      uow,
    });

    await expect(
      service.editFinishTime(EMPLOYEE, "wi_8", NEW_END),
    ).rejects.toThrow("audit table unavailable");

    // The edit was attempted inside the transaction and rolled back with it.
    expect(f.intervals.endInterval).toHaveBeenCalledTimes(1);
    expect(state.endedAt).toEqual(ORIGINAL_END);
    expect(state.endedAtIsManual).toBe(false);
  });

  // --- overlap prevention (Step 13) ---
  const NEIGHBOUR_START = new Date("2026-07-17T12:00:00Z");
  const neighbour = () =>
    makeInterval({
      id: "wi_next",
      startedAt: NEIGHBOUR_START,
      endedAt: new Date("2026-07-17T13:00:00Z"),
    });

  it("allows a finish exactly equal to the next interval's start (touching, not overlapping)", async () => {
    const f = makeFakes({
      intervalById: endedInterval({ id: "wi_8" }),
      overlapCandidates: [neighbour()],
    });

    // New finish == neighbour.startedAt (12:00): adjacent, allowed.
    const interval = await f.service.editFinishTime(EMPLOYEE, "wi_8", NEIGHBOUR_START);

    expect(f.intervals.endInterval).toHaveBeenCalledExactlyOnceWith(
      "wi_8",
      NEIGHBOUR_START,
      true,
    );
    expect(interval.endedAt).toEqual(NEIGHBOUR_START);
  });

  it("rejects a finish one minute past the next interval's start (overlap)", async () => {
    const f = makeFakes({
      intervalById: endedInterval({ id: "wi_8" }),
      overlapCandidates: [neighbour()],
    });

    await expect(
      f.service.editFinishTime(EMPLOYEE, "wi_8", new Date("2026-07-17T12:01:00Z")),
    ).rejects.toBeInstanceOf(IntervalOverlapError);
    expect(f.intervals.endInterval).not.toHaveBeenCalled();
    expect(f.audit.append).not.toHaveBeenCalled();
  });

  it("rejects an overlap with a still-running interval (open-ended)", async () => {
    const f = makeFakes({
      intervalById: endedInterval({ id: "wi_8" }),
      overlapCandidates: [
        makeInterval({ id: "wi_run", startedAt: new Date("2026-07-17T13:00:00Z"), endedAt: null }),
      ],
    });

    await expect(
      f.service.editFinishTime(EMPLOYEE, "wi_8", new Date("2026-07-17T13:30:00Z")),
    ).rejects.toBeInstanceOf(IntervalOverlapError);
    expect(f.intervals.endInterval).not.toHaveBeenCalled();
  });

  // --- session bounds (Step 13) ---
  const SESSION_CLOSED = {
    id: "ws_1",
    userId: "user_1",
    clockIn: new Date("2026-07-17T09:00:00Z"),
    clockOut: new Date("2026-07-17T12:00:00Z"),
    location: "OFFICE" as const,
  };

  it("allows a finish exactly at the session clock-out", async () => {
    const f = makeFakes({
      intervalById: endedInterval({ id: "wi_8" }),
      parentSession: SESSION_CLOSED,
    });

    const interval = await f.service.editFinishTime(
      EMPLOYEE,
      "wi_8",
      new Date("2026-07-17T12:00:00Z"),
    );

    expect(f.intervals.endInterval).toHaveBeenCalledExactlyOnceWith(
      "wi_8",
      new Date("2026-07-17T12:00:00Z"),
      true,
    );
    expect(interval.endedAt).toEqual(new Date("2026-07-17T12:00:00Z"));
  });

  it("rejects a finish one minute past the session clock-out", async () => {
    const f = makeFakes({
      intervalById: endedInterval({ id: "wi_8" }),
      parentSession: SESSION_CLOSED,
    });

    await expect(
      f.service.editFinishTime(EMPLOYEE, "wi_8", new Date("2026-07-17T12:01:00Z")),
    ).rejects.toBeInstanceOf(IntervalOutsideSessionError);
    expect(f.intervals.endInterval).not.toHaveBeenCalled();
    expect(f.audit.append).not.toHaveBeenCalled();
  });
});

describe("listMyTasks", () => {
  it("delegates to the repository with the user id and filter", async () => {
    const f = makeFakes({});

    const tasks = await f.service.listMyTasks("user_1", { status: "ACTIVE" });

    expect(f.tasks.findByUser).toHaveBeenCalledExactlyOnceWith("user_1", {
      status: "ACTIVE",
    });
    expect(tasks).toHaveLength(1);
  });
});

// A closed interval inside WIDE_SESSION, for the start+end edit path.
const closedInterval = (over: Partial<WorkIntervalRecord> = {}): WorkIntervalRecord =>
  makeInterval({
    id: "wi_8",
    startedAt: new Date("2026-07-17T10:00:00Z"),
    endedAt: new Date("2026-07-17T11:00:00Z"),
    endedAtIsManual: false,
    ...over,
  });

const IV_START = new Date("2026-07-17T10:15:00Z");
const IV_END = new Date("2026-07-17T11:30:00Z");

describe("editIntervalTimes", () => {
  it("moves both endpoints, flags manual, and audits OVERRIDE (owner)", async () => {
    const f = makeFakes({ intervalById: closedInterval() });

    const result = await f.service.editIntervalTimes(EMPLOYEE, "wi_8", IV_START, IV_END);

    expect(f.intervals.updateTimes).toHaveBeenCalledExactlyOnceWith("wi_8", IV_START, IV_END, true);
    expect(result.endedAtIsManual).toBe(true);
    expect(f.audit.append).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ entityType: "WorkInterval", action: "OVERRIDE", actorId: "user_1" }),
    );
  });

  it("lets an admin edit another user's interval", async () => {
    const f = makeFakes({ intervalById: closedInterval() });
    await expect(
      f.service.editIntervalTimes(ADMIN, "wi_8", IV_START, IV_END),
    ).resolves.toBeDefined();
  });

  it("forbids an employee editing another user's interval", async () => {
    const f = makeFakes({ intervalById: closedInterval({ userId: "user_1" }) });
    await expect(
      f.service.editIntervalTimes({ id: "user_2", role: "EMPLOYEE" }, "wi_8", IV_START, IV_END),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(f.intervals.updateTimes).not.toHaveBeenCalled();
  });

  it("rejects a running interval", async () => {
    const f = makeFakes({ intervalById: makeInterval({ id: "wi_8", endedAt: null }) });
    await expect(
      f.service.editIntervalTimes(EMPLOYEE, "wi_8", IV_START, IV_END),
    ).rejects.toBeInstanceOf(IntervalStillRunningError);
  });

  it("rejects end on/before start", async () => {
    const f = makeFakes({ intervalById: closedInterval() });
    await expect(
      f.service.editIntervalTimes(EMPLOYEE, "wi_8", IV_END, IV_START),
    ).rejects.toBeInstanceOf(InvalidIntervalEndError);
  });

  it("rejects a start before the session clock-in", async () => {
    const f = makeFakes({ intervalById: closedInterval(), parentSession: SESSION_CLOSED_EDIT });
    // SESSION clock-in 09:00 → a start at 08:30 is outside.
    await expect(
      f.service.editIntervalTimes(
        EMPLOYEE,
        "wi_8",
        new Date("2026-07-17T08:30:00Z"),
        new Date("2026-07-17T11:00:00Z"),
      ),
    ).rejects.toBeInstanceOf(IntervalOutsideSessionError);
    expect(f.intervals.updateTimes).not.toHaveBeenCalled();
  });

  it("rejects an overlap with a sibling interval", async () => {
    const f = makeFakes({
      intervalById: closedInterval(),
      overlapCandidates: [
        makeInterval({
          id: "wi_next",
          startedAt: new Date("2026-07-17T11:00:00Z"),
          endedAt: new Date("2026-07-17T12:00:00Z"),
        }),
      ],
    });
    await expect(
      f.service.editIntervalTimes(
        EMPLOYEE,
        "wi_8",
        new Date("2026-07-17T10:15:00Z"),
        new Date("2026-07-17T11:30:00Z"),
      ),
    ).rejects.toBeInstanceOf(IntervalOverlapError);
    expect(f.audit.append).not.toHaveBeenCalled();
  });
});

// A CLOSED session (has a clock-out) so editSessionTimes can target it.
const SESSION_CLOSED_EDIT: WorkSessionRecord = {
  id: "ws_1",
  userId: "user_1",
  clockIn: new Date("2026-07-17T09:00:00Z"),
  clockOut: new Date("2026-07-17T12:00:00Z"),
  location: "OFFICE",
};
const NEW_IN = new Date("2026-07-17T09:30:00Z");
const NEW_OUT = new Date("2026-07-17T11:30:00Z");

describe("editSessionTimes", () => {
  it("updates a closed session's times and audits OVERRIDE (owner)", async () => {
    const f = makeFakes({
      parentSession: SESSION_CLOSED_EDIT,
      sessionIntervals: [closedInterval()], // 10:00–11:00, inside the new window
    });

    const result = await f.service.editSessionTimes(EMPLOYEE, "ws_1", NEW_IN, NEW_OUT);

    expect(f.sessions.updateTimes).toHaveBeenCalledExactlyOnceWith("ws_1", NEW_IN, NEW_OUT);
    expect(result.clockIn).toEqual(NEW_IN);
    expect(f.audit.append).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ entityType: "WorkSession", action: "OVERRIDE", actorId: "user_1" }),
    );
  });

  it("refuses an open session", async () => {
    const f = makeFakes({ parentSession: { ...SESSION_CLOSED_EDIT, clockOut: null } });
    await expect(
      f.service.editSessionTimes(EMPLOYEE, "ws_1", NEW_IN, NEW_OUT),
    ).rejects.toBeInstanceOf(SessionStillOpenError);
  });

  it("rejects a not-found session", async () => {
    const f = makeFakes({});
    f.sessions.getSessionById.mockResolvedValueOnce(null);
    await expect(
      f.service.editSessionTimes(EMPLOYEE, "ghost", NEW_IN, NEW_OUT),
    ).rejects.toBeInstanceOf(SessionNotFoundError);
  });

  it("rejects clock-out on/before clock-in", async () => {
    const f = makeFakes({ parentSession: SESSION_CLOSED_EDIT });
    await expect(
      f.service.editSessionTimes(EMPLOYEE, "ws_1", NEW_OUT, NEW_IN),
    ).rejects.toBeInstanceOf(InvalidClockOutError);
  });

  it("rejects a window that would exclude a logged interval", async () => {
    const f = makeFakes({
      parentSession: SESSION_CLOSED_EDIT,
      // Interval 08:00–09:00 would fall before a 09:30 clock-in.
      sessionIntervals: [
        closedInterval({
          startedAt: new Date("2026-07-17T08:00:00Z"),
          endedAt: new Date("2026-07-17T09:00:00Z"),
        }),
      ],
    });
    await expect(
      f.service.editSessionTimes(EMPLOYEE, "ws_1", NEW_IN, NEW_OUT),
    ).rejects.toBeInstanceOf(IntervalOutsideSessionError);
    expect(f.sessions.updateTimes).not.toHaveBeenCalled();
  });

  it("rejects an overlap with another of the user's sessions", async () => {
    const f = makeFakes({
      parentSession: SESSION_CLOSED_EDIT,
      sessionIntervals: [],
      sessionOverlapCandidates: [
        {
          id: "ws_other",
          userId: "user_1",
          clockIn: new Date("2026-07-17T11:00:00Z"),
          clockOut: new Date("2026-07-17T13:00:00Z"),
          location: "HOME",
        },
      ],
    });
    await expect(
      f.service.editSessionTimes(EMPLOYEE, "ws_1", NEW_IN, NEW_OUT),
    ).rejects.toBeInstanceOf(SessionOverlapError);
    expect(f.audit.append).not.toHaveBeenCalled();
  });

  it("forbids an employee editing another user's session", async () => {
    const f = makeFakes({ parentSession: SESSION_CLOSED_EDIT });
    await expect(
      f.service.editSessionTimes({ id: "user_2", role: "EMPLOYEE" }, "ws_1", NEW_IN, NEW_OUT),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});
