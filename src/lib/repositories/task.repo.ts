import { prisma } from "@/lib/db";
import type { NewTask, TaskStatusValue } from "@/lib/services/ports";
import type { Db } from "./db-client";

/**
 * Thin data access for Task. No business rules; soft-deleted rows are
 * invisible through this module.
 */
export function makeTaskRepo(db: Db) {
  return {
    create(data: NewTask) {
      return db.task.create({
        data: {
          userId: data.userId,
          kind: data.kind,
          description: data.description,
          githubRepo: data.githubRepo,
          githubIssueNumber: data.githubIssueNumber,
          githubIssueTitle: data.githubIssueTitle,
          githubIssueUrl: data.githubIssueUrl,
        },
      });
    },

    findById(id: string) {
      return db.task.findFirst({
        where: { id, deletedAt: null },
      });
    },

    findByUser(userId: string, filter?: { status?: TaskStatusValue }) {
      return db.task.findMany({
        where: {
          userId,
          deletedAt: null,
          ...(filter?.status ? { status: filter.status } : {}),
        },
        orderBy: { updatedAt: "desc" },
      });
    },

    async softDelete(id: string, at: Date): Promise<void> {
      await db.task.update({
        where: { id },
        data: { deletedAt: at },
      });
    },
  };
}

/** Default instance bound to the root client (non-transactional reads/writes). */
export const taskRepo = makeTaskRepo(prisma);
