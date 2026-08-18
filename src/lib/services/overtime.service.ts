import {
  durationMinutes,
  splitRegularAndOvertimeMinutes,
  workDateFor,
} from "@/lib/time";
import { OvertimeAlreadyReviewedError, OvertimeNotFoundError } from "./errors";
import type {
  OvertimeApprovalRecord,
  OvertimeRepository,
  SessionRangeReader,
  UnitOfWork,
  UserDirectory,
} from "./ports";

/**
 * Overtime detection + review. Framework-free; repositories injected.
 *
 * Pay is based on CLOCKED time (WorkSession clockIn→clockOut), not the sum of
 * task intervals — sessions are "what you're paid for", tasks are "why" (the
 * Step-2 decision). All day grouping is done in APP_TIMEZONE via the tested
 * time.ts helpers (workDateFor, durationMinutes, splitRegularAndOvertimeMinutes).
 *
 * Midnight-spanning rule: a session is attributed IN FULL to the calendar day
 * of its clockIn (in APP_TIMEZONE). A shift that starts 11pm Mon and ends 2am
 * Tue counts entirely toward Monday — simple, auditable, and stable (the day a
 * session belongs to never changes after it starts). It is never split.
 *
 * Open session: an unfinished session is valued with `now` as a provisional
 * end so the in-progress day shows a live total, but a record is only PERSISTED
 * for COMPLETED days (workDate strictly before today in APP_TIMEZONE). The
 * nightly job runs after the workday closes, when the day's sessions are done.
 */

export type EvaluateOutcome =
  | "no-overtime"
  | "created"
  | "updated"
  | "skipped-decided"
  | "not-persisted-incomplete-day";

export interface EvaluateResult {
  userId: string;
  workDate: string;
  totalMinutes: number;
  overtimeMinutes: number;
  completedDay: boolean;
  outcome: EvaluateOutcome;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * A generous UTC window guaranteed to contain every instant of the given
 * APP_TIMEZONE calendar day (any UTC offset). The precise attribution is done
 * afterwards with workDateFor; this only bounds the rows scanned.
 */
function utcWindowFor(workDate: string): { start: Date; end: Date } {
  const ref = new Date(`${workDate}T00:00:00.000Z`).getTime();
  return { start: new Date(ref - DAY_MS), end: new Date(ref + 2 * DAY_MS) };
}

export interface OvertimeServiceDeps {
  sessions: SessionRangeReader;
  overtime: OvertimeRepository;
  users: UserDirectory;
  uow: UnitOfWork;
  /**
   * Resolves APP_TIMEZONE lazily. A getter (not a plain string) so the
   * composition root can wire `() => env.APP_TIMEZONE` without reading env at
   * module load — `next build` evaluates that module without secrets present.
   */
  getTimeZone: () => string;
  /** Daily overtime threshold in minutes (lazy, like getTimeZone). */
  getOvertimeThreshold: () => number;
}

export function createOvertimeService({
  sessions,
  overtime,
  users,
  uow,
  getTimeZone,
  getOvertimeThreshold,
}: OvertimeServiceDeps) {
  /**
   * Sums a user's clocked minutes for `workDate` (attributed by clockIn's day),
   * then upserts a PENDING OvertimeApproval when > 8h — but only for completed
   * days, and never over an already-decided (APPROVED/REJECTED) record.
   *
   * Triggered manually via the admin route for now; a nightly cron will call
   * this after each workday closes. It must not assume the route is its only
   * caller.
   */
  async function evaluateDay(
    userId: string,
    workDate: string,
    now: Date = new Date(),
  ): Promise<EvaluateResult> {
    const timeZone = getTimeZone();
    const { start, end } = utcWindowFor(workDate);
    const candidateSessions = await sessions.findByUserWithClockInBetween(
      userId,
      start,
      end,
    );
    const daySessions = candidateSessions.filter(
      (session) => workDateFor(session.clockIn, timeZone) === workDate,
    );

    let totalMinutes = 0;
    for (const session of daySessions) {
      // Open session → provisional end = now (see file header).
      const endInstant = session.clockOut ?? now;
      if (endInstant.getTime() > session.clockIn.getTime()) {
        totalMinutes += durationMinutes(session.clockIn, endInstant);
      }
    }

    const { overtime: overtimeMinutes } = splitRegularAndOvertimeMinutes(
      totalMinutes,
      getOvertimeThreshold(),
    );
    const completedDay = workDate < workDateFor(now, timeZone);

    const base = { userId, workDate, totalMinutes, overtimeMinutes, completedDay };

    if (overtimeMinutes === 0) {
      return { ...base, outcome: "no-overtime" };
    }
    if (!completedDay) {
      return { ...base, outcome: "not-persisted-incomplete-day" };
    }

    const existing = await overtime.findByUserAndDate(userId, workDate);
    if (existing && existing.status !== "PENDING") {
      // Never silently overwrite a human decision.
      return { ...base, outcome: "skipped-decided" };
    }
    if (existing) {
      await overtime.updateTotalMinutes(existing.id, totalMinutes);
      return { ...base, outcome: "updated" };
    }
    await overtime.create({ userId, workDate, totalMinutes });
    return { ...base, outcome: "created" };
  }

  return {
    evaluateDay,

    /** Evaluates every user for a given day (for the "all users" cron/route). */
    async evaluateDayForAllUsers(
      workDate: string,
      now: Date = new Date(),
    ): Promise<EvaluateResult[]> {
      const ids = await users.listAllIds();
      const results: EvaluateResult[] = [];
      for (const id of ids) {
        results.push(await evaluateDay(id, workDate, now));
      }
      return results;
    },

    /**
     * Admin approves/rejects a PENDING record, stamping the decision and
     * writing an audit row in the same transaction. Re-reviewing an
     * already-decided record is rejected.
     */
    async reviewOvertime(
      approvalId: string,
      reviewerId: string,
      decision: "APPROVED" | "REJECTED",
      note: string | undefined,
      now: Date = new Date(),
    ): Promise<OvertimeApprovalRecord> {
      const existing = await overtime.findById(approvalId);
      if (!existing) {
        throw new OvertimeNotFoundError();
      }
      if (existing.status !== "PENDING") {
        throw new OvertimeAlreadyReviewedError(
          `This record was already ${existing.status.toLowerCase()}`,
        );
      }

      return uow.run(async (tx) => {
        const updated = await tx.overtime.review(approvalId, {
          status: decision,
          reviewedById: reviewerId,
          reviewedAt: now,
          note,
        });
        await tx.audit.append({
          entityType: "OvertimeApproval",
          entityId: approvalId,
          action: "UPDATE",
          actorId: reviewerId,
          changes: {
            before: { status: existing.status },
            after: { status: decision, note: note ?? null },
          },
        });
        return updated;
      });
    },

    /** The attention queue: all PENDING overtime records. */
    listPendingOvertime(): Promise<OvertimeApprovalRecord[]> {
      return overtime.listPending();
    },
  };
}

export type OvertimeService = ReturnType<typeof createOvertimeService>;
