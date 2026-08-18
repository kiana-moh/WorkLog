import { beforeEach, describe, expect, it, type Mock, vi } from "vitest";

// The route's auth boundary (CRON_SECRET bearer check) is what is under test;
// stub env and the composed service.
vi.mock("@/lib/env", () => ({ env: { CRON_SECRET: "test-cron-secret-1234" } }));
vi.mock("@/lib/services", () => ({
  githubSyncService: { syncOpenIssues: vi.fn() },
}));

import { env } from "@/lib/env";
import { githubSyncService } from "@/lib/services";
import { POST } from "./route";

const mockSync = githubSyncService.syncOpenIssues as unknown as Mock;
const mutableEnv = env as unknown as { CRON_SECRET?: string };

function post(headers: Record<string, string> = {}): Request {
  return new Request("http://app:3000/api/internal/cron/github-sync", {
    method: "POST",
    headers,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mutableEnv.CRON_SECRET = "test-cron-secret-1234";
  mockSync.mockResolvedValue({ ok: true, fetched: 2, upserted: 2, closed: 0 });
});

describe("POST /api/internal/cron/github-sync — auth", () => {
  it("runs the sync with the correct bearer token", async () => {
    const res = await POST(post({ authorization: "Bearer test-cron-secret-1234" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, fetched: 2, upserted: 2, closed: 0 });
    expect(mockSync).toHaveBeenCalledTimes(1);
  });

  it("rejects a missing token with 401 and does not sync", async () => {
    const res = await POST(post());
    expect(res.status).toBe(401);
    expect(mockSync).not.toHaveBeenCalled();
  });

  it("rejects a wrong token with 401", async () => {
    const res = await POST(post({ authorization: "Bearer wrong" }));
    expect(res.status).toBe(401);
    expect(mockSync).not.toHaveBeenCalled();
  });

  it("returns 503 when CRON_SECRET is not configured", async () => {
    mutableEnv.CRON_SECRET = undefined;
    const res = await POST(post({ authorization: "Bearer anything" }));
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("CRON_NOT_CONFIGURED");
    expect(mockSync).not.toHaveBeenCalled();
  });
});
