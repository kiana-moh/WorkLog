import { prisma } from "@/lib/db";
import type { WorkLocation } from "@/generated/prisma/enums";
import type { Db } from "./db-client";

/**
 * Thin data access for WorkSession. No business rules here — services decide
 * what may happen; this module only knows how to read and write rows.
 * Soft-deleted rows are filtered out as a data-access convention.
 */
export function makeWorkSessionRepo(db: Db) {
  return {
    /** The user's open (not clocked out, not soft-deleted) session, if any. */
    findOpenSession(userId: string) {
      return db.workSession.findFirst({
        where: { userId, clockOut: null, deletedAt: null },
      });
    },

    createSession(userId: string, clockIn: Date, location: WorkLocation) {
      return db.workSession.create({
        data: { userId, clockIn, location },
      });
    },

    closeSession(sessionId: string, clockOut: Date) {
      return db.workSession.update({
        where: { id: sessionId },
        data: { clockOut },
      });
    },

    getSessionById(sessionId: string) {
      return db.workSession.findFirst({
        where: { id: sessionId, deletedAt: null },
      });
    },

    updateTimes(sessionId: string, clockIn: Date, clockOut: Date) {
      return db.workSession.update({
        where: { id: sessionId },
        data: { clockIn, clockOut },
      });
    },

    /**
     * The user's other non-deleted sessions that could overlap [windowStart,
     * windowEnd]. Boundary-inclusive; the service decides overlap precisely. An
     * open session (clockOut null) is open-ended and a candidate if it starts
     * on/before windowEnd.
     */
    findOverlapCandidatesForUser(
      userId: string,
      excludeId: string,
      windowStart: Date,
      windowEnd: Date,
    ) {
      return db.workSession.findMany({
        where: {
          userId,
          deletedAt: null,
          id: { not: excludeId },
          clockIn: { lte: windowEnd },
          OR: [{ clockOut: null }, { clockOut: { gte: windowStart } }],
        },
      });
    },

    /**
     * Every currently-open session (no clockOut), across all users. Read by the
     * admin team-overview to show who is clocked in and from where. Not scoped
     * to one user — it is an admin-only, whole-company status read.
     */
    listOpenSessions() {
      return db.workSession.findMany({
        where: { clockOut: null, deletedAt: null },
        select: { userId: true, location: true, clockIn: true },
      });
    },

    /**
     * Non-deleted sessions for the user whose clockIn falls in [start, end).
     * Used by overtime evaluation, which then narrows to a precise Toronto day
     * via workDateFor — this range only bounds the rows scanned.
     */
    findByUserWithClockInBetween(userId: string, start: Date, end: Date) {
      return db.workSession.findMany({
        where: {
          userId,
          deletedAt: null,
          clockIn: { gte: start, lt: end },
        },
        orderBy: { clockIn: "asc" },
      });
    },
  };
}

/** Default instance bound to the root client (non-transactional reads/writes). */
export const workSessionRepo = makeWorkSessionRepo(prisma);
