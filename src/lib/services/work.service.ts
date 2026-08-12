import { assertOwnershipOrAdmin, type Caller } from "./authz";
import {
  AlreadyRunningIntervalError,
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

/**
 * Half-open overlap test for two intervals. [aStart, aEnd) overlaps [bStart,
 * bEnd); a null bEnd means the other interval is still running (open-ended).
 * Touching endpoints (aEnd === bStart) do NOT overlap — adjacent intervals are
 * allowed.
 */
function intervalsOverlap(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date | null): boolean {
  const bStartsBeforeAEnds = bStart.getTime() < aEnd.getTime();
  const bEndsAfterAStarts = bEnd === null || aStart.getTime() < bEnd.getTime();
  return bStartsBeforeAEnds && bEndsAfterAStarts;
}
import type {
  IntervalRepository,
  IssueCacheReader,
  SessionRepository,
  TaskRecord,
  TaskRepository,
  TaskStatusValue,
  UnitOfWork,
  WorkIntervalRecord,
  WorkSessionRecord,
} from "./ports";

/**
 * Task + WorkInterval business logic ("what am I working on right now").
 * Framework-free; all data access goes through injected repository ports and
 * multi-write operations run inside the injected UnitOfWork.
 *
 * Interval lifecycle rule (no ambiguous states):
 * - A RUNNING interval (endedAt IS NULL) can only be ended by finishWork
 *   (endedAt = server now) or by clock-out's auto-close. editFinishTime
 *   refuses running intervals (IntervalStillRunningError).
 * - editFinishTime is strictly a correction of an interval that already has a
 *   finish time; it always sets endedAtIsManual = true and appends an
 *   OVERRIDE audit row in the same transaction.
 */

export type StartWorkInput =
  | { existingTaskId: string }
  | { kind: "FREE_TEXT"; description: string }
  | {
      kind: "GITHUB_ISSUE";
      githubRepo: string;
      githubIssueNumber: number;
      githubIssueTitle: string;
      githubIssueUrl: string;
    };

export interface StartWorkResult {
  task: TaskRecord;
  interval: WorkIntervalRecord;
}

export interface WorkServiceDeps {
  sessions: SessionRepository;
  tasks: TaskRepository;
  intervals: IntervalRepository;
  uow: UnitOfWork;
  /**
   * Optional read into the GitHub issue cache. When present, starting work on a
   * GITHUB_ISSUE freezes the cache's current title/url onto the Task. Omitting
   * it (or a cache miss) falls back to the client-supplied metadata — a stale
   * or unreachable cache must never block time-logging.
   */
  issueCache?: IssueCacheReader;
}

export function createWorkService({
  sessions,
  tasks,
  intervals,
  uow,
  issueCache,
}: WorkServiceDeps) {
  return {
    /**
     * Starts working: resumes an existing task or creates a new one, and opens
     * a WorkInterval at `now` tied to the caller's open session. Requires being
     * clocked in and having no other work in progress (one thing at a time;
     * the DB partial unique index WorkInterval_one_running_per_user is the
     * concurrency backstop). Task lookup/creation and interval creation are
     * one transaction.
     *
     * The interval is always logged against the CALLER (caller.id); when
     * resuming an existing task, the caller must own it or be an admin.
     */
    async startWork(
      caller: Caller,
      input: StartWorkInput,
      now: Date,
    ): Promise<StartWorkResult> {
      const openSession = await sessions.findOpenSession(caller.id);
      if (!openSession) {
        throw new NotClockedInError("You must be clocked in to start work");
      }
      const running = await intervals.findRunningForUser(caller.id);
      if (running) {
        throw new AlreadyRunningIntervalError(
          `You already have work in progress (since ${running.startedAt.toISOString()}) — finish it first`,
        );
      }

      return uow.run(async (tx) => {
        let task: TaskRecord;
        if ("existingTaskId" in input) {
          const existing = await tx.tasks.findById(input.existingTaskId);
          if (!existing) {
            throw new TaskNotFoundError();
          }
          assertOwnershipOrAdmin(existing.userId, caller);
          if (existing.status === "ARCHIVED") {
            throw new TaskArchivedError();
          }
          task = existing;
        } else if (input.kind === "FREE_TEXT") {
          task = await tx.tasks.create({
            userId: caller.id,
            kind: "FREE_TEXT",
            description: input.description,
          });
        } else {
          // GITHUB_ISSUE. If the issue is in the cache, freeze its current
          // title/url onto the task (authoritative at logging time; the Task
          // copy is immutable thereafter). A cache miss falls back to the
          // client-supplied metadata rather than blocking work.
          let title = input.githubIssueTitle;
          let url = input.githubIssueUrl;
          if (issueCache) {
            const cached = await issueCache.findOpen(
              input.githubRepo,
              input.githubIssueNumber,
            );
            if (cached) {
              title = cached.title;
              url = cached.url;
            }
          }
          task = await tx.tasks.create({
            userId: caller.id,
            kind: "GITHUB_ISSUE",
            githubRepo: input.githubRepo,
            githubIssueNumber: input.githubIssueNumber,
            githubIssueTitle: title,
            githubIssueUrl: url,
          });
        }

        const interval = await tx.intervals.create({
          userId: caller.id, // denormalized on purpose: backs the one-running-per-user DB invariant
          taskId: task.id,
          workSessionId: openSession.id,
          startedAt: now,
        });
        return { task, interval };
      });
    },

    /**
     * Finishes the running interval at `now` (endedAtIsManual = false). This —
     * or clock-out's auto-close — is the only way a running interval ends.
     * Self-scoped: `userId` is the session id and only that user's running
     * interval is touched, so there is no cross-user access to guard.
     */
    async finishWork(userId: string, now: Date): Promise<WorkIntervalRecord> {
      const running = await intervals.findRunningForUser(userId);
      if (!running) {
        throw new NoRunningIntervalError();
      }
      if (now.getTime() <= running.startedAt.getTime()) {
        throw new InvalidIntervalEndError(
          `Finish time (${now.toISOString()}) must be after the start time (${running.startedAt.toISOString()})`,
        );
      }
      return intervals.endInterval(running.id, now, false);
    },

    /**
     * Corrects the finish time of an interval that already has one (the
     * "forgot to finish, clock-out auto-closed it" case). The caller must own
     * the interval or be an admin (an admin may correct any user's interval).
     * Refuses running intervals — those must go through finishWork. The
     * interval update and the OVERRIDE audit row (actor = caller) are one
     * transaction: an edit without its audit record cannot exist.
     */
    async editFinishTime(
      caller: Caller,
      intervalId: string,
      newEndedAt: Date,
    ): Promise<WorkIntervalRecord> {
      const interval = await intervals.findById(intervalId);
      if (!interval) {
        throw new IntervalNotFoundError();
      }
      assertOwnershipOrAdmin(interval.userId, caller);
      if (interval.endedAt === null) {
        throw new IntervalStillRunningError();
      }
      if (newEndedAt.getTime() <= interval.startedAt.getTime()) {
        throw new InvalidIntervalEndError(
          `Finish time (${newEndedAt.toISOString()}) must be after the start time (${interval.startedAt.toISOString()})`,
        );
      }

      const previousEndedAt = interval.endedAt;
      return uow.run(async (tx) => {
        // The interval must stay within its parent session's clocked window: a
        // task cannot extend past clock-out or before clock-in. (Read inside the
        // transaction so the check is consistent with the write.)
        const session = await tx.sessions.getSessionById(interval.workSessionId);
        if (
          session &&
          (newEndedAt.getTime() < session.clockIn.getTime() ||
            (session.clockOut !== null &&
              newEndedAt.getTime() > session.clockOut.getTime()))
        ) {
          throw new IntervalOutsideSessionError(
            `Finish time (${newEndedAt.toISOString()}) is outside the work session ` +
              `(${session.clockIn.toISOString()} – ${session.clockOut?.toISOString() ?? "open"})`,
          );
        }

        // The new finish must not overlap any of the user's other intervals.
        // The DB partial-unique index only blocks two RUNNING intervals; two
        // completed intervals overlapping is only reachable via editing.
        const candidates = await tx.intervals.findOverlapCandidates(
          interval.userId,
          intervalId,
          interval.startedAt,
          newEndedAt,
        );
        if (
          candidates.some((c) =>
            intervalsOverlap(interval.startedAt, newEndedAt, c.startedAt, c.endedAt),
          )
        ) {
          throw new IntervalOverlapError();
        }

        const updated = await tx.intervals.endInterval(intervalId, newEndedAt, true);
        await tx.audit.append({
          entityType: "WorkInterval",
          entityId: intervalId,
          action: "OVERRIDE",
          actorId: caller.id,
          changes: {
            before: { endedAt: previousEndedAt.toISOString() },
            after: { endedAt: newEndedAt.toISOString() },
          },
        });
        return updated;
      });
    },

    /**
     * Corrects BOTH endpoints of a closed interval (the click-to-edit path).
     * Generalizes editFinishTime: it additionally lets the START move, and
     * validates the whole [start, end] against the session window and the
     * user's other intervals. Ownership-or-admin; refuses running intervals;
     * sets endedAtIsManual = true; the update + OVERRIDE audit are one
     * transaction.
     */
    async editIntervalTimes(
      caller: Caller,
      intervalId: string,
      newStartedAt: Date,
      newEndedAt: Date,
    ): Promise<WorkIntervalRecord> {
      const interval = await intervals.findById(intervalId);
      if (!interval) {
        throw new IntervalNotFoundError();
      }
      assertOwnershipOrAdmin(interval.userId, caller);
      if (interval.endedAt === null) {
        throw new IntervalStillRunningError();
      }
      if (newEndedAt.getTime() <= newStartedAt.getTime()) {
        throw new InvalidIntervalEndError(
          `Finish time (${newEndedAt.toISOString()}) must be after the start time (${newStartedAt.toISOString()})`,
        );
      }

      const before = { startedAt: interval.startedAt, endedAt: interval.endedAt };
      return uow.run(async (tx) => {
        // Both endpoints must sit within the parent session's clocked window.
        const session = await tx.sessions.getSessionById(interval.workSessionId);
        if (
          session &&
          (newStartedAt.getTime() < session.clockIn.getTime() ||
            (session.clockOut !== null && newEndedAt.getTime() > session.clockOut.getTime()))
        ) {
          throw new IntervalOutsideSessionError(
            `Times must fall within the work session ` +
              `(${session.clockIn.toISOString()} – ${session.clockOut?.toISOString() ?? "open"})`,
          );
        }

        const candidates = await tx.intervals.findOverlapCandidates(
          interval.userId,
          intervalId,
          newStartedAt,
          newEndedAt,
        );
        if (
          candidates.some((c) => intervalsOverlap(newStartedAt, newEndedAt, c.startedAt, c.endedAt))
        ) {
          throw new IntervalOverlapError();
        }

        const updated = await tx.intervals.updateTimes(intervalId, newStartedAt, newEndedAt, true);
        await tx.audit.append({
          entityType: "WorkInterval",
          entityId: intervalId,
          action: "OVERRIDE",
          actorId: caller.id,
          changes: {
            before: {
              startedAt: before.startedAt.toISOString(),
              endedAt: before.endedAt.toISOString(),
            },
            after: { startedAt: newStartedAt.toISOString(), endedAt: newEndedAt.toISOString() },
          },
        });
        return updated;
      });
    },

    /**
     * Corrects a CLOSED session's clock-in/clock-out (the click-a-day path).
     * Ownership-or-admin. Refuses an open session (edit it by clocking out, so
     * we never race the one-open-per-user invariant). The new window must still
     * CONTAIN every logged interval, and must not overlap another of the user's
     * sessions. Update + OVERRIDE audit are one transaction.
     */
    async editSessionTimes(
      caller: Caller,
      sessionId: string,
      newClockIn: Date,
      newClockOut: Date,
    ): Promise<WorkSessionRecord> {
      const session = await sessions.getSessionById(sessionId);
      if (!session) {
        throw new SessionNotFoundError();
      }
      assertOwnershipOrAdmin(session.userId, caller);
      if (session.clockOut === null) {
        throw new SessionStillOpenError();
      }
      if (newClockOut.getTime() <= newClockIn.getTime()) {
        throw new InvalidClockOutError();
      }

      const before = { clockIn: session.clockIn, clockOut: session.clockOut };
      return uow.run(async (tx) => {
        // The window must still contain every logged interval of the session.
        const ivs = await tx.intervals.findBySession(sessionId);
        for (const iv of ivs) {
          const ivEnd = iv.endedAt ?? iv.startedAt;
          if (
            iv.startedAt.getTime() < newClockIn.getTime() ||
            ivEnd.getTime() > newClockOut.getTime()
          ) {
            throw new IntervalOutsideSessionError(
              "A logged task falls outside the new clock-in/clock-out window — " +
                "adjust the task times first, or widen the window.",
            );
          }
        }

        // No overlap with the user's other sessions (an open one is open-ended).
        const candidates = await tx.sessions.findOverlapCandidatesForUser(
          session.userId,
          sessionId,
          newClockIn,
          newClockOut,
        );
        if (
          candidates.some((c) => intervalsOverlap(newClockIn, newClockOut, c.clockIn, c.clockOut))
        ) {
          throw new SessionOverlapError();
        }

        const updated = await tx.sessions.updateTimes(sessionId, newClockIn, newClockOut);
        await tx.audit.append({
          entityType: "WorkSession",
          entityId: sessionId,
          action: "OVERRIDE",
          actorId: caller.id,
          changes: {
            before: {
              clockIn: before.clockIn.toISOString(),
              clockOut: before.clockOut.toISOString(),
            },
            after: { clockIn: newClockIn.toISOString(), clockOut: newClockOut.toISOString() },
          },
        });
        return updated;
      });
    },

    /**
     * The caller's own tasks, optionally filtered by status. Self-scoped: the
     * id comes from the session, so there is no cross-user access to guard.
     */
    listMyTasks(
      userId: string,
      filter?: { status?: TaskStatusValue },
    ): Promise<TaskRecord[]> {
      return tasks.findByUser(userId, filter);
    },
  };
}

export type WorkService = ReturnType<typeof createWorkService>;
