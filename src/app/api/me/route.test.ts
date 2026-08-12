import { describe, expect, it, type Mock, vi } from "vitest";

// Mock only the auth guard; the route otherwise uses the real serializer.
vi.mock("@/lib/auth/guard", () => ({ requireUser: vi.fn() }));

import { requireUser } from "@/lib/auth/guard";
import { GET } from "./route";

const mockRequireUser = requireUser as unknown as Mock;

describe("GET /api/me — response shape", () => {
  it("returns id/role/name/email and never leaks rate/pay", async () => {
    // Even if the upstream object carried rateCents (it never should), the
    // route's serializer must drop it — proving the shape at the boundary.
    mockRequireUser.mockResolvedValue({
      id: "u1",
      role: "EMPLOYEE",
      name: "Sam",
      email: "sam@example.test",
      rateCents: 123456,
    });

    const res = await GET();
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body).toEqual({
      id: "u1",
      role: "EMPLOYEE",
      name: "Sam",
      email: "sam@example.test",
    });
    expect(body).not.toHaveProperty("rateCents");
  });
});
