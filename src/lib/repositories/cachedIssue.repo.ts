import { prisma } from "@/lib/db";
import type {
  CachedIssueKey,
  CachedIssueRecord,
  RawIssue,
} from "@/lib/services/ports";
import type { Db } from "./db-client";

/**
 * Thin data access for the CachedIssue picker mirror. No business rules; the
 * sync service decides what to upsert and close.
 */
export function makeCachedIssueRepo(db: Db) {
  return {
    /** Insert or update by (repo, issueNumber), marking the row open. */
    async upsert(issue: RawIssue, syncedAt: Date): Promise<void> {
      await db.cachedIssue.upsert({
        where: {
          repo_issueNumber: { repo: issue.repo, issueNumber: issue.issueNumber },
        },
        create: {
          repo: issue.repo,
          issueNumber: issue.issueNumber,
          title: issue.title,
          url: issue.url,
          state: issue.state,
          isOpen: true,
          githubUpdatedAt: issue.githubUpdatedAt,
          syncedAt,
        },
        update: {
          title: issue.title,
          url: issue.url,
          state: issue.state,
          isOpen: true,
          githubUpdatedAt: issue.githubUpdatedAt,
          syncedAt,
        },
      });
    },

    /** Currently-open cached issues, optionally scoped to one repo. */
    listOpen(filter?: { repo?: string }): Promise<CachedIssueRecord[]> {
      return db.cachedIssue.findMany({
        where: { isOpen: true, ...(filter?.repo ? { repo: filter.repo } : {}) },
        orderBy: [{ repo: "asc" }, { issueNumber: "asc" }],
      });
    },

    /** A single currently-open cached issue, or null. */
    findOpen(repo: string, issueNumber: number): Promise<CachedIssueRecord | null> {
      return db.cachedIssue.findFirst({
        where: { repo, issueNumber, isOpen: true },
      });
    },

    /** Flip the given issues to isOpen = false; returns how many rows changed. */
    async markClosed(keys: CachedIssueKey[], at: Date): Promise<number> {
      if (keys.length === 0) return 0;
      const result = await db.cachedIssue.updateMany({
        where: {
          isOpen: true,
          OR: keys.map((key) => ({ repo: key.repo, issueNumber: key.issueNumber })),
        },
        data: { isOpen: false, syncedAt: at },
      });
      return result.count;
    },
  };
}

/** Default instance bound to the root client. */
export const cachedIssueRepo = makeCachedIssueRepo(prisma);
