import { Octokit } from "octokit";
import { env } from "@/lib/env";
import { GitHubUnavailableError } from "@/lib/services/errors";
import type { IssueSource, RawIssue } from "@/lib/services/ports";

/**
 * Thin, read-only GitHub client. It only *fetches* — Worklog never writes to
 * GitHub (no comments, no status changes). Every network failure, auth
 * rejection, or timeout is converted to a typed GitHubUnavailableError so a raw
 * Octokit error never escapes into service or route code.
 *
 * A hard per-request timeout guarantees a hung GitHub call can't hang a
 * request; combined with the sync service swallowing GitHubUnavailableError,
 * GitHub being slow or down can never block time-logging.
 */

/** The slice of Octokit we depend on — keeps the client injectable in tests. */
export interface OctokitLike {
  paginate: (route: string, params?: Record<string, unknown>) => Promise<unknown[]>;
}

interface RepoResponse {
  name: string;
  full_name: string;
  archived: boolean;
  has_issues: boolean;
}

interface IssueResponse {
  number: number;
  title: string;
  html_url: string;
  state: string;
  updated_at: string;
  // GitHub models pull requests as issues; this field is present only on PRs.
  pull_request?: unknown;
}

/**
 * Rejects with GitHubUnavailableError if `op` doesn't settle within `ms`. The
 * underlying request may keep running, but it can no longer hold up the caller.
 */
function withTimeout<T>(op: () => Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new GitHubUnavailableError(`GitHub request exceeded ${ms}ms`));
    }, ms);
    op().then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export interface GitHubClientConfig {
  octokit: OctokitLike;
  org: string;
  /** Hard timeout applied to each paginated GitHub call. */
  timeoutMs: number;
}

export function createGitHubClient({
  octokit,
  org,
  timeoutMs,
}: GitHubClientConfig): IssueSource {
  return {
    async fetchOpenIssues(): Promise<RawIssue[]> {
      try {
        const repos = (await withTimeout(
          () => octokit.paginate("GET /orgs/{org}/repos", { org, per_page: 100, type: "all" }),
          timeoutMs,
        )) as RepoResponse[];

        // Skip archived repos and repos with issues disabled — they can't
        // contribute open issues and only cost round-trips.
        const active = repos.filter((repo) => !repo.archived && repo.has_issues);

        const issues: RawIssue[] = [];
        for (const repo of active) {
          const raw = (await withTimeout(
            () =>
              octokit.paginate("GET /repos/{owner}/{repo}/issues", {
                owner: org,
                repo: repo.name,
                state: "open",
                per_page: 100,
              }),
            timeoutMs,
          )) as IssueResponse[];

          for (const issue of raw) {
            // Pull requests come back from the issues endpoint too; exclude them.
            if (issue.pull_request) continue;
            issues.push({
              repo: repo.full_name,
              issueNumber: issue.number,
              title: issue.title,
              url: issue.html_url,
              state: issue.state,
              githubUpdatedAt: new Date(issue.updated_at),
            });
          }
        }
        return issues;
      } catch (error) {
        // All-or-nothing: any failure (including a timeout mid-pagination)
        // throws, so a partially-fetched list can never be mistaken for a
        // complete snapshot by the sync service.
        throw error instanceof GitHubUnavailableError
          ? error
          : new GitHubUnavailableError("Failed to fetch issues from GitHub", error);
      }
    },
  };
}

let cachedSource: IssueSource | null = null;

/**
 * Lazy default source bound to env (real Octokit, 10s per-call timeout). Built
 * on first use so importing this module stays side-effect-free and `next build`
 * never needs GITHUB_TOKEN.
 */
export const githubIssueSource: IssueSource = {
  fetchOpenIssues() {
    if (!cachedSource) {
      const octokit = new Octokit({ auth: env.GITHUB_TOKEN }) as unknown as OctokitLike;
      cachedSource = createGitHubClient({ octokit, org: env.GITHUB_ORG, timeoutMs: 10_000 });
    }
    return cachedSource.fetchOpenIssues();
  },
};
