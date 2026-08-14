import { describe, expect, it, vi } from "vitest";
import { GitHubUnavailableError } from "./errors";
import {
  createGitHubSyncService,
  issueMatchesQuery,
} from "./githubSync.service";
import type {
  CachedIssueRecord,
  CachedIssueRepository,
  IssueSource,
  RawIssue,
} from "./ports";

const SYNCED_AT = new Date("2026-07-17T12:00:00Z");

function raw(repo: string, number: number, title: string, extra: Partial<RawIssue> = {}): RawIssue {
  return {
    repo,
    issueNumber: number,
    title,
    url: `https://github.com/${repo}/issues/${number}`,
    state: "open",
    githubUpdatedAt: new Date("2026-07-17T00:00:00Z"),
    ...extra,
  };
}

function cached(
  repo: string,
  number: number,
  title: string,
  overrides: Partial<CachedIssueRecord> = {},
): CachedIssueRecord {
  return {
    repo,
    issueNumber: number,
    title,
    url: `https://github.com/${repo}/issues/${number}`,
    state: "open",
    isOpen: true,
    githubUpdatedAt: new Date("2026-07-17T00:00:00Z"),
    syncedAt: new Date("2026-07-10T00:00:00Z"),
    ...overrides,
  };
}

const keyOf = (i: { repo: string; issueNumber: number }) => `${i.repo}#${i.issueNumber}`;

/**
 * Faithful in-memory CachedIssueRepository: mirrors the Prisma repo's upsert /
 * listOpen (isOpen + repo filter) / findOpen / markClosed semantics so the sync
 * algorithm is genuinely exercised.
 */
function makeFakeCache(initial: CachedIssueRecord[] = []) {
  const rows = new Map<string, CachedIssueRecord>();
  for (const row of initial) rows.set(keyOf(row), { ...row });

  const repo: CachedIssueRepository = {
    upsert: vi.fn<CachedIssueRepository["upsert"]>(async (issue, syncedAt) => {
      rows.set(keyOf(issue), {
        repo: issue.repo,
        issueNumber: issue.issueNumber,
        title: issue.title,
        url: issue.url,
        state: issue.state,
        isOpen: true,
        githubUpdatedAt: issue.githubUpdatedAt,
        syncedAt,
      });
    }),
    listOpen: vi.fn<CachedIssueRepository["listOpen"]>(async (filter) =>
      [...rows.values()]
        .filter((r) => r.isOpen && (!filter?.repo || r.repo === filter.repo))
        .sort((a, b) => a.repo.localeCompare(b.repo) || a.issueNumber - b.issueNumber)
        .map((r) => ({ ...r })),
    ),
    findOpen: vi.fn<CachedIssueRepository["findOpen"]>(async (r, n) => {
      const row = rows.get(`${r}#${n}`);
      return row && row.isOpen ? { ...row } : null;
    }),
    markClosed: vi.fn<CachedIssueRepository["markClosed"]>(async (keys, at) => {
      let count = 0;
      for (const key of keys) {
        const row = rows.get(keyOf(key));
        if (row && row.isOpen) {
          row.isOpen = false;
          row.syncedAt = at;
          count += 1;
        }
      }
      return count;
    }),
  };
  return { repo, rows };
}

function makeSource(behavior: () => Promise<RawIssue[]>): IssueSource {
  return { fetchOpenIssues: vi.fn<IssueSource["fetchOpenIssues"]>(behavior) };
}

describe("syncOpenIssues", () => {
  it("upserts every fetched issue into a fresh cache", async () => {
    const { repo, rows } = makeFakeCache();
    const source = makeSource(async () => [
      raw("org/a", 1, "First"),
      raw("org/a", 2, "Second"),
      raw("org/b", 5, "Fifth"),
    ]);
    const service = createGitHubSyncService({ source, cache: repo });

    const summary = await service.syncOpenIssues(SYNCED_AT);

    expect(summary).toEqual({ ok: true, fetched: 3, upserted: 3, closed: 0 });
    expect(rows.size).toBe(3);
    expect(rows.get("org/a#1")?.title).toBe("First");
    expect([...rows.values()].every((r) => r.isOpen)).toBe(true);
  });

  it("updates changed titles and marks issues no longer open as closed", async () => {
    const { repo, rows } = makeFakeCache([
      cached("org/a", 1, "Old title"),
      cached("org/a", 2, "Second"),
      cached("org/b", 5, "Fifth"),
    ]);
    // GitHub now: #1 retitled, #2 present, #5 gone (closed upstream).
    const source = makeSource(async () => [
      raw("org/a", 1, "New title"),
      raw("org/a", 2, "Second"),
    ]);
    const service = createGitHubSyncService({ source, cache: repo });

    const summary = await service.syncOpenIssues(SYNCED_AT);

    expect(summary).toEqual({ ok: true, fetched: 2, upserted: 2, closed: 1 });
    expect(rows.get("org/a#1")?.title).toBe("New title");
    expect(rows.get("org/a#2")?.isOpen).toBe(true);
    expect(rows.get("org/b#5")?.isOpen).toBe(false); // dropped from picker
  });

  it("is idempotent: a second identical run changes nothing and closes nothing", async () => {
    const { repo, rows } = makeFakeCache();
    const source = makeSource(async () => [
      raw("org/a", 1, "First"),
      raw("org/b", 5, "Fifth"),
    ]);
    const service = createGitHubSyncService({ source, cache: repo });

    const first = await service.syncOpenIssues(SYNCED_AT);
    const snapshotAfterFirst = new Map([...rows].map(([k, v]) => [k, { ...v }]));

    const second = await service.syncOpenIssues(new Date("2026-07-17T13:00:00Z"));

    expect(first).toEqual({ ok: true, fetched: 2, upserted: 2, closed: 0 });
    expect(second).toEqual({ ok: true, fetched: 2, upserted: 2, closed: 0 });
    // Open/closed state is stable across runs (syncedAt may advance).
    expect([...rows.keys()].sort()).toEqual([...snapshotAfterFirst.keys()].sort());
    for (const [k, v] of rows) {
      expect(v.isOpen).toBe(snapshotAfterFirst.get(k)?.isOpen);
      expect(v.title).toBe(snapshotAfterFirst.get(k)?.title);
    }
  });

  it("converges: after closing a removed issue, further runs close nothing more", async () => {
    const { repo, rows } = makeFakeCache([cached("org/a", 1, "A"), cached("org/b", 5, "B")]);
    const source = makeSource(async () => [raw("org/a", 1, "A")]); // #5 gone
    const service = createGitHubSyncService({ source, cache: repo });

    const first = await service.syncOpenIssues(SYNCED_AT);
    const second = await service.syncOpenIssues(new Date("2026-07-17T14:00:00Z"));

    expect(first.closed).toBe(1);
    expect(second.closed).toBe(0);
    expect(rows.get("org/b#5")?.isOpen).toBe(false);
  });

  describe("resilience / partial-failure guard", () => {
    it("returns a clean failure summary when the source throws GitHubUnavailableError", async () => {
      const { repo } = makeFakeCache([cached("org/a", 1, "Keep me")]);
      const source = makeSource(async () => {
        throw new GitHubUnavailableError("GitHub request exceeded 10000ms");
      });
      const service = createGitHubSyncService({ source, cache: repo });

      // Must resolve (not throw) — the outage cannot escape to the caller.
      const summary = await service.syncOpenIssues(SYNCED_AT);

      expect(summary.ok).toBe(false);
      expect(summary).toMatchObject({ fetched: 0, upserted: 0, closed: 0 });
      expect(summary.error).toContain("10000ms");
    });

    it("does NOT upsert or close anything when the fetch fails (cache preserved)", async () => {
      const { repo, rows } = makeFakeCache([
        cached("org/a", 1, "One"),
        cached("org/a", 2, "Two"),
      ]);
      // A fetch that fails midway surfaces as a throw (all-or-nothing source).
      const source = makeSource(async () => {
        throw new GitHubUnavailableError("connection reset mid-pagination");
      });
      const service = createGitHubSyncService({ source, cache: repo });

      await service.syncOpenIssues(SYNCED_AT);

      expect(repo.upsert).not.toHaveBeenCalled();
      expect(repo.markClosed).not.toHaveBeenCalled();
      // Every previously-cached issue is still open and unchanged.
      expect(rows.get("org/a#1")?.isOpen).toBe(true);
      expect(rows.get("org/a#2")?.isOpen).toBe(true);
      expect(rows.size).toBe(2);
    });

    it("also swallows a non-GitHubUnavailableError from the source", async () => {
      const { repo } = makeFakeCache([cached("org/a", 1, "Keep me")]);
      const source = makeSource(async () => {
        throw new Error("unexpected boom");
      });
      const service = createGitHubSyncService({ source, cache: repo });

      const summary = await service.syncOpenIssues(SYNCED_AT);

      expect(summary.ok).toBe(false);
      expect(summary.error).toContain("boom");
      expect(repo.markClosed).not.toHaveBeenCalled();
    });
  });
});

describe("listOpenIssues", () => {
  function seed() {
    return makeFakeCache([
      cached("org/a", 1, "Fix login bug"),
      cached("org/a", 2, "Add logout button"),
      cached("org/b", 5, "Refactor the parser"),
      cached("org/b", 6, "Ancient closed thing", { isOpen: false }),
    ]);
  }

  it("returns all open issues and never closed ones", async () => {
    const { repo } = seed();
    const service = createGitHubSyncService({ source: makeSource(async () => []), cache: repo });

    const issues = await service.listOpenIssues();

    expect(issues.map((i) => i.issueNumber)).toEqual([1, 2, 5]);
    expect(issues.some((i) => i.issueNumber === 6)).toBe(false);
  });

  it("filters by repo", async () => {
    const { repo } = seed();
    const service = createGitHubSyncService({ source: makeSource(async () => []), cache: repo });

    const issues = await service.listOpenIssues({ repo: "org/a" });

    expect(issues.map((i) => i.issueNumber)).toEqual([1, 2]);
  });

  it("filters by a case-insensitive title query", async () => {
    const { repo } = seed();
    const service = createGitHubSyncService({ source: makeSource(async () => []), cache: repo });

    const issues = await service.listOpenIssues({ query: "LOG" });

    // "Fix login bug" and "Add logout button" both contain "log".
    expect(issues.map((i) => i.issueNumber).sort()).toEqual([1, 2]);
  });

  it("matches an issue number query", async () => {
    const { repo } = seed();
    const service = createGitHubSyncService({ source: makeSource(async () => []), cache: repo });

    expect((await service.listOpenIssues({ query: "5" })).map((i) => i.issueNumber)).toEqual([5]);
    expect((await service.listOpenIssues({ query: "#5" })).map((i) => i.issueNumber)).toEqual([5]);
  });

  it("never surfaces a closed issue even when the query matches its title", async () => {
    const { repo } = seed();
    const service = createGitHubSyncService({ source: makeSource(async () => []), cache: repo });

    const issues = await service.listOpenIssues({ query: "Ancient" });

    expect(issues).toEqual([]);
  });
});

describe("issueMatchesQuery", () => {
  const issue = cached("org/a", 42, "Fix the Flux Capacitor");

  it("matches title substrings case-insensitively", () => {
    expect(issueMatchesQuery(issue, "flux")).toBe(true);
    expect(issueMatchesQuery(issue, "CAPACITOR")).toBe(true);
    expect(issueMatchesQuery(issue, "banana")).toBe(false);
  });

  it("matches the issue number, with or without a leading #", () => {
    expect(issueMatchesQuery(issue, "42")).toBe(true);
    expect(issueMatchesQuery(issue, "#42")).toBe(true);
    expect(issueMatchesQuery(issue, "4")).toBe(false); // exact number, not substring
  });

  it("treats an empty/whitespace query as matching everything", () => {
    expect(issueMatchesQuery(issue, "")).toBe(true);
    expect(issueMatchesQuery(issue, "   ")).toBe(true);
  });
});
