import { prisma } from "@/lib/db";
import type { NewInterval } from "@/lib/services/ports";
import type { Db } from "./db-client";

/**
 * Thin data access for WorkInterval. No business rules; soft-deleted rows are
 * invisible through this module.
 */
export function makeWorkIntervalRepo(db: Db) {
  return {
    /** The user's running (endedAt IS NULL, not soft-deleted) interval, if any. */
    findRunningForUser(userId: string) {
      return db.workInterval.findFirst({
        where: { userId, endedAt: null, deletedAt: null },
      });
    },

    create(data: NewInterval) {
      return db.workInterval.create({
        data: {
          userId: data.userId,
          taskId: data.taskId,
          workSessionId: data.workSessionId,
          startedAt: data.startedAt,
        },
      });
    },

    endInterval(id: string, endedAt: Date, isManual: boolean) {
      return db.workInterval.update({
        where: { id },
        data: { endedAt, endedAtIsManual: isManual },
      });
    },

    updateTimes(id: string, startedAt: Date, endedAt: Date, isManual: boolean) {
      return db.workInterval.update({
        where: { id },
        data: { startedAt, endedAt, endedAtIsManual: isManual },
      });
    },

    findById(id: string) {
      return db.workInterval.findFirst({
        where: { id, deletedAt: null },
      });
    },

    /** The session's non-deleted intervals (for session-window containment). */
    findBySession(sessionId: string) {
      return db.workInterval.findMany({
        where: { workSessionId: sessionId, deletedAt: null },
        orderBy: { startedAt: "asc" },
      });
    },

    /**
     * Completed (endedAt not null, not soft-deleted) intervals for the user
     * whose startedAt falls in [start, end), each with its Task, newest first.
     * Feeds the employee's daily log.
     */
    findCompletedForUserBetween(userId: string, start: Date, end: Date) {
      return db.workInterval.findMany({
        where: {
          userId,
          deletedAt: null,
          endedAt: { not: null },
          startedAt: { gte: start, lt: end },
        },
        include: { task: true },
        orderBy: { startedAt: "desc" },
      });
    },

    /**
     * Every completed interval across ALL users whose startedAt falls in
     * [start, end), each with its Task, oldest first. Admin-only, whole-company
     * read feeding the dashboard's spend-per-issue attribution and the
     * edited-finish-times list. Not user-scoped by design.
     */
    listCompletedWithTaskBetween(start: Date, end: Date) {
      return db.workInterval.findMany({
        where: {
          deletedAt: null,
          endedAt: { not: null },
          startedAt: { gte: start, lt: end },
        },
        include: { task: true },
        orderBy: { startedAt: "asc" },
      });
    },

    async softDelete(id: string, at: Date): Promise<void> {
      await db.workInterval.update({
        where: { id },
        data: { deletedAt: at },
      });
    },

    /**
     * The user's other non-deleted intervals that could overlap [windowStart,
     * windowEnd]. Boundary-inclusive (<= / >=) so a touching neighbour is
     * returned and the service's overlap rule — not this query — decides. A
     * running interval (endedAt null) is open-ended and always a candidate if
     * it starts before windowEnd.
     */
    findOverlapCandidates(userId: string, excludeId: string, windowStart: Date, windowEnd: Date) {
      return db.workInterval.findMany({
        where: {
          userId,
          deletedAt: null,
          id: { not: excludeId },
          startedAt: { lte: windowEnd },
          OR: [{ endedAt: null }, { endedAt: { gte: windowStart } }],
        },
      });
    },

    /**
     * Ends every running (endedAt IS NULL) interval for the user at `endedAt`,
     * marking them as system-closed (endedAtIsManual = false). Returns how
     * many intervals were closed.
     */
    async closeRunningIntervalsForUser(userId: string, endedAt: Date): Promise<number> {
      const result = await db.workInterval.updateMany({
        where: { userId, endedAt: null, deletedAt: null },
        data: { endedAt, endedAtIsManual: false },
      });
      return result.count;
    },
  };
}

/** Default instance bound to the root client (non-transactional reads/writes). */
export const workIntervalRepo = makeWorkIntervalRepo(prisma);
