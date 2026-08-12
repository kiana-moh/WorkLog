import { describe, expect, it, vi } from "vitest";
import {
  AlreadyClockedInError,
  DomainError,
  InvalidClockOutError,
  NotClockedInError,
} from "./errors";
import type {
  AuditLogRepository,
  OvertimeRepository,
  PayScheduleRepository,
  TaskRepository,
  TxRepos,
  UnitOfWork,
  UserRepository,
  WorkSessionRecord,
} from "./ports";
import { createSessionService } from "./session.service";

const NOW = new Date("2026-07-17T14:00:00Z");
const EARLIER = new Date("2026-07-17T09:00:00Z");

function makeSession(overrides: Partial<WorkSessionRecord> = {}): WorkSessionRecord {
  return {
    id: "ws_1",
    userId: "user_1",
    clockIn: EARLIER,
    clockOut: null,
    location: "HOME",
    ...overrides,
  };
}

function makeRepos(openSession: WorkSessionRecord | null) {
  const sessions = {
    findOpenSession: vi.fn(async () => openSession),
    createSession: vi.fn(
      async (userId: string, clockIn: Date, location: WorkSessionRecord["location"]) =>
        makeSession({ id: "ws_new", userId, clockIn, location }),
    ),
    closeSession: vi.fn(async (sessionId: string, clockOut: Date) =>
      makeSession({ ...(openSession ?? makeSession()), id: sessionId, clockOut }),
    ),
    getSessionById: vi.fn(async () => openSession),
    updateTimes: vi.fn(async (sessionId: string, clockIn: Date, clockOut: Date) =>
      makeSession({ ...(openSession ?? makeSession()), id: sessionId, clockIn, clockOut }),
    ),
    findOverlapCandidatesForUser: vi.fn(async () => []),
  };
  const intervals = {
    findRunningForUser: vi.fn(async () => null),
    create: vi.fn(),
    endInterval: vi.fn(),
    updateTimes: vi.fn(),
    findById: vi.fn(async () => null),
    findBySession: vi.fn(async () => []),
    softDelete: vi.fn(),
    closeRunningIntervalsForUser: vi.fn(async () => 0),
    findOverlapCandidates: vi.fn(async () => []),
  };
  // Pass-through unit of work: hands the SAME mocks back as the tx bundle, so
  // per-test assertions can stay on `sessions` / `intervals`. (vi.fn cannot
  // carry the generic signature, hence the cast.)
  const runMock = vi.fn(async (fn: (tx: TxRepos) => Promise<unknown>) =>
    fn({
      sessions,
      intervals,
      tasks: {} as TaskRepository,
      audit: {} as AuditLogRepository,
      users: {} as UserRepository,
      overtime: {} as OvertimeRepository,
      paySchedule: {} as PayScheduleRepository,
    }),
  );
  const uow: UnitOfWork = { run: runMock as UnitOfWork["run"] };
  return { sessions, intervals, uow };
}

describe("clockIn", () => {
  it("creates a session with the given user, time, and location when none is open", async () => {
    const repos = makeRepos(null);
    const service = createSessionService(repos.sessions, repos.intervals, repos.uow);

    const session = await service.clockIn("user_1", "OFFICE", NOW);

    expect(repos.sessions.createSession).toHaveBeenCalledExactlyOnceWith(
      "user_1",
      NOW,
      "OFFICE",
    );
    expect(session).toMatchObject({
      userId: "user_1",
      clockIn: NOW,
      clockOut: null,
      location: "OFFICE",
    });
  });

  it("throws AlreadyClockedInError when an open session exists", async () => {
    const repos = makeRepos(makeSession());
    const service = createSessionService(repos.sessions, repos.intervals, repos.uow);

    await expect(service.clockIn("user_1", "HOME", NOW)).rejects.toBeInstanceOf(
      AlreadyClockedInError,
    );
  });

  it("never writes when it rejects (guard runs before create)", async () => {
    const repos = makeRepos(makeSession());
    const service = createSessionService(repos.sessions, repos.intervals, repos.uow);

    await expect(service.clockIn("user_1", "HOME", NOW)).rejects.toThrow();
    expect(repos.sessions.createSession).not.toHaveBeenCalled();
  });

  it("exposes a stable error code for the API layer", async () => {
    const repos = makeRepos(makeSession());
    const service = createSessionService(repos.sessions, repos.intervals, repos.uow);

    const error = await service.clockIn("user_1", "HOME", NOW).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe("ALREADY_CLOCKED_IN");
  });
});

describe("clockOut", () => {
  it("throws NotClockedInError when no session is open", async () => {
    const repos = makeRepos(null);
    const service = createSessionService(repos.sessions, repos.intervals, repos.uow);

    await expect(service.clockOut("user_1", NOW)).rejects.toBeInstanceOf(
      NotClockedInError,
    );
    expect(repos.sessions.closeSession).not.toHaveBeenCalled();
    expect(repos.intervals.closeRunningIntervalsForUser).not.toHaveBeenCalled();
    expect(repos.uow.run).not.toHaveBeenCalled();
  });

  it("throws InvalidClockOutError when now equals clockIn", async () => {
    const repos = makeRepos(makeSession({ clockIn: NOW }));
    const service = createSessionService(repos.sessions, repos.intervals, repos.uow);

    await expect(
      service.clockOut("user_1", new Date(NOW.getTime())),
    ).rejects.toBeInstanceOf(InvalidClockOutError);
    expect(repos.sessions.closeSession).not.toHaveBeenCalled();
    expect(repos.uow.run).not.toHaveBeenCalled();
  });

  it("throws InvalidClockOutError when now is before clockIn", async () => {
    const repos = makeRepos(makeSession({ clockIn: NOW }));
    const service = createSessionService(repos.sessions, repos.intervals, repos.uow);

    await expect(service.clockOut("user_1", EARLIER)).rejects.toBeInstanceOf(
      InvalidClockOutError,
    );
    expect(repos.sessions.closeSession).not.toHaveBeenCalled();
  });

  it("closes the open session at now and reports auto-closed intervals", async () => {
    const repos = makeRepos(makeSession({ id: "ws_42", clockIn: EARLIER }));
    repos.intervals.closeRunningIntervalsForUser.mockResolvedValue(2);
    const service = createSessionService(repos.sessions, repos.intervals, repos.uow);

    const result = await service.clockOut("user_1", NOW);

    expect(repos.sessions.closeSession).toHaveBeenCalledExactlyOnceWith("ws_42", NOW);
    expect(result.session.clockOut).toEqual(NOW);
    expect(result.autoClosedIntervals).toBe(2);
  });

  it("closes running intervals for the same user at the same instant", async () => {
    const repos = makeRepos(makeSession());
    const service = createSessionService(repos.sessions, repos.intervals, repos.uow);

    await service.clockOut("user_1", NOW);

    expect(repos.intervals.closeRunningIntervalsForUser).toHaveBeenCalledExactlyOnceWith(
      "user_1",
      NOW,
    );
  });

  it("performs interval-close and session-close through the same transaction handle", async () => {
    // Distinct tx-bound mocks: if the service wrote through its outer repos
    // instead of the bundle provided by uow.run, these would go uncalled.
    const open = makeSession({ id: "ws_7" });
    const txSessions = {
      findOpenSession: vi.fn(),
      createSession: vi.fn(),
      closeSession: vi.fn(async (id: string, clockOut: Date) =>
        makeSession({ id, clockOut }),
      ),
      getSessionById: vi.fn(),
      updateTimes: vi.fn(),
      findOverlapCandidatesForUser: vi.fn(async () => []),
    };
    const txIntervals = {
      findRunningForUser: vi.fn(),
      create: vi.fn(),
      endInterval: vi.fn(),
      updateTimes: vi.fn(),
      findById: vi.fn(),
      findBySession: vi.fn(async () => []),
      softDelete: vi.fn(),
      closeRunningIntervalsForUser: vi.fn(async () => 3),
      findOverlapCandidates: vi.fn(async () => []),
    };
    const outer = makeRepos(open);
    const runMock = vi.fn(async (fn: (tx: TxRepos) => Promise<unknown>) =>
      fn({
        sessions: txSessions,
        intervals: txIntervals,
        tasks: {} as TaskRepository,
        audit: {} as AuditLogRepository,
        users: {} as UserRepository,
        overtime: {} as OvertimeRepository,
        paySchedule: {} as PayScheduleRepository,
      }),
    );
    const uow: UnitOfWork = { run: runMock as UnitOfWork["run"] };
    const service = createSessionService(outer.sessions, outer.intervals, uow);

    const result = await service.clockOut("user_1", NOW);

    expect(uow.run).toHaveBeenCalledTimes(1);
    expect(txIntervals.closeRunningIntervalsForUser).toHaveBeenCalledExactlyOnceWith(
      "user_1",
      NOW,
    );
    expect(txSessions.closeSession).toHaveBeenCalledExactlyOnceWith("ws_7", NOW);
    // The outer (non-transactional) repos performed no writes.
    expect(outer.sessions.closeSession).not.toHaveBeenCalled();
    expect(outer.intervals.closeRunningIntervalsForUser).not.toHaveBeenCalled();
    expect(result.autoClosedIntervals).toBe(3);
  });

  it("reports zero auto-closed intervals when none were running", async () => {
    const repos = makeRepos(makeSession());
    const service = createSessionService(repos.sessions, repos.intervals, repos.uow);

    const result = await service.clockOut("user_1", NOW);
    expect(result.autoClosedIntervals).toBe(0);
  });
});
