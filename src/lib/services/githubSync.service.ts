import { GitHubUnavailableError } from "./errors";
import type {
  CachedIssueRecord,
  CachedIssueRepository,
  IssueSource,
} from "./ports";

/**
 * GitHub issue sync + cache-backed reads. Framework-free; the issue source
 * (GitHub client) and the cache repository are injected.
 *
 * Resilience is the whole point: syncOpenIssues never throws for a GitHub
 * outage, and listOpenIssues serves entirely from the local cache — so the
 * picker stays instant and available even when GitHub is slow or down, and
 * time-logging is never blocked by an external dependency.
 */

export interface SyncSummary {
  ok: boolean;
  fetched: number;
  upserted: number;
  closed: number;
  /** Present only when ok === false. */
  error?: string;
}

export interface ListOpenIssuesFilter {
  query?: string;
  repo?: string;
}

/**
 * Pure, case-insensitive picker match: a title substring, or the issue number
 * (with or without a leading '#'). Exported for direct unit testing.
 */
export function issueMatchesQuery(issue: CachedIssueRecord, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (q === "") return true;
  if (issue.title.toLowerCase().includes(q)) return true;
  const numeric = q.startsWith("#") ? q.slice(1) : q;
  if (numeric !== "" && String(issue.issueNumber) === numeric) return true;
  return false;
}

function keyOf(issue: { repo: string; issueNumber: number }): string {
  return `${issue.repo}#${issue.issueNumber}`;
}

export interface GitHubSyncDeps {
  source: IssueSource;
  cache: CachedIssueRepository;
}

export function createGitHubSyncService({ source, cache }: GitHubSyncDeps) {
  return {
    /**
     * Refreshes the cache from GitHub. Idempotent: running it twice against an
     * unchanged GitHub produces the same cache state. Returns counts; never
     * throws for a GitHub outage.
     *
     * Also called from a scheduled/cron trigger in a later step — it must not
     * assume it is only invoked from the sync route.
     */
    async syncOpenIssues(now: Date = new Date()): Promise<SyncSummary> {
      let snapshot: Awaited<ReturnType<IssueSource["fetchOpenIssues"]>>;
      try {
        snapshot = await source.fetchOpenIssues();
      } catch (error) {
        // Resilience: a GitHub outage must never propagate to the caller. The
        // existing cache stays fully intact and served; we only report it.
        const message =
          error instanceof GitHubUnavailableError ? error.message : String(error);
        console.error("[githubSync] fetch failed; cache left intact:", message);
        return { ok: false, fetched: 0, upserted: 0, closed: 0, error: message };
      }

      // PARTIAL-FAILURE GUARD: reaching this point means the fetch COMPLETED.
      // The source is all-or-nothing (a truncated/mid-pagination fetch throws
      // above), so the snapshot is a full picture of GitHub's open issues. Only
      // with a complete snapshot is it safe to treat "cached-open but absent
      // from the snapshot" as "closed on GitHub" — otherwise a truncated fetch
      // would wrongly close every issue it simply hadn't reached yet.
      const snapshotKeys = new Set(snapshot.map(keyOf));

      // Snapshot the currently-open cache BEFORE upserting, so the set
      // difference (open-in-cache minus present-in-snapshot) is well-defined.
      const existingOpen = await cache.listOpen();

      let upserted = 0;
      for (const issue of snapshot) {
        await cache.upsert(issue, now);
        upserted += 1;
      }

      const toClose = existingOpen
        .filter((cached) => !snapshotKeys.has(keyOf(cached)))
        .map((cached) => ({ repo: cached.repo, issueNumber: cached.issueNumber }));
      const closed = await cache.markClosed(toClose, now);

      return { ok: true, fetched: snapshot.length, upserted, closed };
    },

    /**
     * Reads open issues for the picker, entirely from the local cache. repo and
     * open-state filtering are pushed to the repository (indexed); the free-text
     * query is applied with the pure matcher above.
     */
    async listOpenIssues(filter: ListOpenIssuesFilter = {}): Promise<CachedIssueRecord[]> {
      const open = await cache.listOpen({ repo: filter.repo });
      const query = filter.query;
      if (!query || query.trim() === "") return open;
      return open.filter((issue) => issueMatchesQuery(issue, query));
    },
  };
}

export type GitHubSyncService = ReturnType<typeof createGitHubSyncService>;
