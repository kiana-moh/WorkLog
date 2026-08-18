import {
  AlreadyClockedInError,
  InvalidClockOutError,
  NotClockedInError,
} from "./errors";
import type {
  IntervalRepository,
  SessionLocation,
  SessionRepository,
  UnitOfWork,
  WorkSessionRecord,
} from "./ports";

export type { SessionLocation, WorkSessionRecord } from "./ports";

/**
 * Clock-in/clock-out business logic. Framework-free: dependencies are narrow
 * repository interfaces injected at construction, so the service unit-tests
 * with in-memory fakes and never touches Prisma or Next.js directly.
 */

export interface ClockOutResult {
  session: WorkSessionRecord;
  /** Running WorkIntervals that were auto-closed because the session ended. */
  autoClosedIntervals: number;
}

export function createSessionService(
  sessions: SessionRepository,
  intervals: IntervalRepository,
  uow: UnitOfWork,
) {
  return {
    /**
     * Opens a work session at `now`. Rejects with AlreadyClockedInError if the
     * user already has one open — the DB partial unique index
     * (WorkSession_one_open_per_user) is the concurrency backstop, but the
     * service checks first to give a clean, typed error.
     */
    async clockIn(
      userId: string,
      location: SessionLocation,
      now: Date,
    ): Promise<WorkSessionRecord> {
      const open = await sessions.findOpenSession(userId);
      if (open) {
        throw new AlreadyClockedInError(
          `You are already clocked in (since ${open.clockIn.toISOString()})`,
        );
      }
      return sessions.createSession(userId, now, location);
    },

    /**
     * Closes the user's open session at `now`. Ending a session pauses
     * in-progress work: any still-running interval is closed at the same
     * instant, flagged as system-set (endedAtIsManual = false). Both writes
     * happen in one transaction — a session can never be closed while its
     * intervals are left running, or vice versa.
     */
    async clockOut(userId: string, now: Date): Promise<ClockOutResult> {
      const open = await sessions.findOpenSession(userId);
      if (!open) {
        throw new NotClockedInError();
      }
      if (now.getTime() <= open.clockIn.getTime()) {
        throw new InvalidClockOutError(
          `Clock-out (${now.toISOString()}) must be after clock-in (${open.clockIn.toISOString()})`,
        );
      }
      return uow.run(async (tx) => {
        const autoClosedIntervals = await tx.intervals.closeRunningIntervalsForUser(
          userId,
          now,
        );
        const session = await tx.sessions.closeSession(open.id, now);
        return { session, autoClosedIntervals };
      });
    },
  };
}

export type SessionService = ReturnType<typeof createSessionService>;
