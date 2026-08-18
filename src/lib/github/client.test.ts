import { afterEach, describe, expect, it, vi } from "vitest";
import { GitHubUnavailableError } from "@/lib/services/errors";
import { createGitHubClient, type OctokitLike } from "./client";

afterEach(() => {
  vi.useRealTimers();
});

const REPOS = [
  { name: "alpha", full_name: "org/alpha", archived: false, has_issues: true },
  { name: "archived", full_name: "org/archived", archived: true, has_issues: true },
  { name: "noissues", full_name: "org/noissues", archived: false, has_issues: false },
];

const ALPHA_ISSUES = [
  {
    number: 1,
    title: "Real issue",
    html_url: "https://github.com/org/alpha/issues/1",
    state: "open",
    updated_at: "2026-07-17T00:00:00Z",
  },
  {
    number: 2,
    title: "A pull request",
    html_url: "https://github.com/org/alpha/pull/2",
    state: "open",
    updated_at: "2026-07-17T00:00:00Z",
    pull_request: { url: "https://api.github.com/…/pulls/2" },
  },
];

describe("createGitHubClient.fetchOpenIssues", () => {
  it("returns normalized issues, skipping PRs, archived repos, and issue-disabled repos", async () => {
    const paginate = vi.fn(async (route: string, params?: Record<string, unknown>) => {
      if (route.includes("/orgs/")) return REPOS;
      if (route.includes("/issues")) {
        return params?.repo === "alpha" ? ALPHA_ISSUES : [];
      }
      return [];
    });
    const octokit: OctokitLike = { paginate };
    const client = createGitHubClient({ octokit, org: "org", timeoutMs: 5_000 });

    const issues = await client.fetchOpenIssues();

    expect(issues).toEqual([
      {
        repo: "org/alpha",
        issueNumber: 1,
        title: "Real issue",
        url: "https://github.com/org/alpha/issues/1",
        state: "open",
        githubUpdatedAt: new Date("2026-07-17T00:00:00Z"),
      },
    ]);
    // Repos listed once; issues fetched only for the one active repo.
    const issueCalls = paginate.mock.calls.filter(([route]) => route.includes("/issues"));
    expect(issueCalls).toHaveLength(1);
    expect(issueCalls[0][1]).toMatchObject({ repo: "alpha", state: "open" });
  });

  it("wraps a raw Octokit/network error as GitHubUnavailableError", async () => {
    const octokit: OctokitLike = {
      paginate: vi.fn(async () => {
        throw new Error("ECONNRESET");
      }),
    };
    const client = createGitHubClient({ octokit, org: "org", timeoutMs: 5_000 });

    await expect(client.fetchOpenIssues()).rejects.toBeInstanceOf(GitHubUnavailableError);
  });

  it("surfaces a hung request as GitHubUnavailableError via the hard timeout", async () => {
    vi.useFakeTimers();
    const octokit: OctokitLike = {
      // Never resolves — simulates GitHub hanging.
      paginate: vi.fn(() => new Promise<unknown[]>(() => {})),
    };
    const client = createGitHubClient({ octokit, org: "org", timeoutMs: 50 });

    const promise = client.fetchOpenIssues();
    const assertion = expect(promise).rejects.toBeInstanceOf(GitHubUnavailableError);
    await vi.advanceTimersByTimeAsync(50);
    await assertion;
  });
});
