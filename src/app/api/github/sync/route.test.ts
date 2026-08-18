import { beforeEach, describe, expect, it, type Mock, vi } from "vitest";

// Mock the auth guard and the composed service; the route's own logic (relaxed
// auth to any user + the per-user rate limit) is what is under test.
vi.mock("@/lib/auth/guard", () => ({ requireUser: vi.fn() }));
vi.mock("@/lib/services", () => ({
  githubSyncService: { syncOpenIssues: vi.fn() },
}));

import { githubSyncRateLimiter } from "@/lib/api/github-sync-rate-limit";
import { requireUser } from "@/lib/auth/guard";
import { githubSyncService } from "@/lib/services";
import { UnauthorizedError } from "@/lib/services/errors";
import { POST } from "./route";

const mockRequireUser = requireUser as unknown as Mock;
const mockSync = githubSyncService.syncOpenIssues as unknown as Mock;

const employee = { id: "emp-1", role: "EMPLOYEE", name: "Emp", email: null };

beforeEach(() => {
  vi.clearAllMocks();
  // The limiter is module-scoped and persists across requests by design, so
  // reset it between cases to keep them independent.
  githubSyncRateLimiter.clear();
  mockSync.mockResolvedValue({ ok: true, fetched: 3, upserted: 3, closed: 0 });
});

describe("POST /api/github/sync — relaxed auth", () => {
  it("allows a non-admin (EMPLOYEE) to trigger a refresh", async () => {
    mockRequireUser.mockResolvedValue(employee);

    const res = await POST();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, fetched: 3, upserted: 3, closed: 0 });
    expect(mockSync).toHaveBeenCalledTimes(1);
  });

  it("rejects an unauthenticated caller with 401", async () => {
    mockRequireUser.mockRejectedValue(new UnauthorizedError());

    const res = await POST();

    expect(res.status).toBe(401);
    expect(mockSync).not.toHaveBeenCalled();
  });
});

describe("POST /api/github/sync — rate limit (one per user per minute)", () => {
  it("blocks a second refresh from the same user with 429 + Retry-After", async () => {
    mockRequireUser.mockResolvedValue(employee);

    const first = await POST();
    expect(first.status).toBe(200);

    const second = await POST();
    expect(second.status).toBe(429);
    expect(second.headers.get("Retry-After")).toBeTruthy();
    const body = await second.json();
    expect(body.error.code).toBe("RATE_LIMITED");
    // The blocked request must not have reached the GitHub-backed service.
    expect(mockSync).toHaveBeenCalledTimes(1);
  });

  it("limits per user — a different user is not blocked", async () => {
    mockRequireUser.mockResolvedValueOnce(employee);
    const first = await POST();
    expect(first.status).toBe(200);

    mockRequireUser.mockResolvedValueOnce({ ...employee, id: "emp-2" });
    const other = await POST();
    expect(other.status).toBe(200);
    expect(mockSync).toHaveBeenCalledTimes(2);
  });
});
