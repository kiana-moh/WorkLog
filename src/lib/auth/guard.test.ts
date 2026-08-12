import { beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import {
  AccountDeactivatedError,
  ForbiddenError,
  UnauthorizedError,
} from "@/lib/services/errors";

// Keep this test fast and DB-free: replace the heavy auth config (NextAuth +
// Prisma adapter), the env proxy, and the user repo with bare mocks so
// importing the guard never touches a real database or env validation.
vi.mock("@/lib/auth/config", () => ({ auth: vi.fn() }));
vi.mock("@/lib/env", () => ({
  env: { NODE_ENV: "test", DEV_FAKE_USER_ID: undefined, DEV_FAKE_USER_ROLE: undefined },
}));
vi.mock("@/lib/repositories/user.repo", () => ({ userRepo: { findById: vi.fn() } }));

import { auth } from "@/lib/auth/config";
import { userRepo } from "@/lib/repositories/user.repo";
import { requireAdmin, requireUser } from "./guard";

const mockAuth = auth as unknown as Mock;
const mockFindById = userRepo.findById as unknown as Mock;

function sessionWith(user: Record<string, unknown>) {
  return { user, expires: "2999-01-01T00:00:00Z" };
}

function userRecord(over: Record<string, unknown> = {}) {
  return {
    id: "user_42",
    role: "EMPLOYEE",
    active: true,
    name: "Ada Employee",
    email: "ada@example.test",
    ...over,
  };
}

beforeEach(() => {
  mockAuth.mockReset();
  mockFindById.mockReset();
});

describe("requireUser", () => {
  it("maps the DB-loaded user to { id, role, name, email }", async () => {
    mockAuth.mockResolvedValue(sessionWith({ id: "user_42" }));
    mockFindById.mockResolvedValue(userRecord());

    await expect(requireUser()).resolves.toEqual({
      id: "user_42",
      role: "EMPLOYEE",
      name: "Ada Employee",
      email: "ada@example.test",
    });
    // Authorization data is read fresh from the DB, keyed by the session id.
    expect(mockFindById).toHaveBeenCalledExactlyOnceWith("user_42");
  });

  it("surfaces the ADMIN role from the database, not the session", async () => {
    mockAuth.mockResolvedValue(sessionWith({ id: "admin_1", role: "EMPLOYEE" }));
    mockFindById.mockResolvedValue(userRecord({ id: "admin_1", role: "ADMIN" }));

    const user = await requireUser();
    expect(user.role).toBe("ADMIN");
  });

  it("throws AccountDeactivatedError for a deactivated user (DB-authoritative lockout)", async () => {
    mockAuth.mockResolvedValue(sessionWith({ id: "user_42" }));
    mockFindById.mockResolvedValue(userRecord({ active: false }));

    await expect(requireUser()).rejects.toBeInstanceOf(AccountDeactivatedError);
  });

  it("throws UnauthorizedError when there is no session", async () => {
    mockAuth.mockResolvedValue(null);
    await expect(requireUser()).rejects.toBeInstanceOf(UnauthorizedError);
    expect(mockFindById).not.toHaveBeenCalled();
  });

  it("throws UnauthorizedError when the session has no user id", async () => {
    mockAuth.mockResolvedValue(sessionWith({ role: "EMPLOYEE" }));
    await expect(requireUser()).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("throws UnauthorizedError when the session is valid but the user row is gone", async () => {
    mockAuth.mockResolvedValue(sessionWith({ id: "ghost" }));
    mockFindById.mockResolvedValue(null);
    await expect(requireUser()).rejects.toBeInstanceOf(UnauthorizedError);
  });
});

describe("requireAdmin", () => {
  it("returns the user when the persisted role is ADMIN", async () => {
    mockAuth.mockResolvedValue(sessionWith({ id: "admin_1" }));
    mockFindById.mockResolvedValue(userRecord({ id: "admin_1", role: "ADMIN" }));
    await expect(requireAdmin()).resolves.toMatchObject({ id: "admin_1", role: "ADMIN" });
  });

  it("throws ForbiddenError when a signed-in user is not an admin", async () => {
    mockAuth.mockResolvedValue(sessionWith({ id: "user_42" }));
    mockFindById.mockResolvedValue(userRecord({ role: "EMPLOYEE" }));
    await expect(requireAdmin()).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("throws AccountDeactivatedError (deactivation beats role) for a deactivated admin", async () => {
    mockAuth.mockResolvedValue(sessionWith({ id: "admin_1" }));
    mockFindById.mockResolvedValue(userRecord({ id: "admin_1", role: "ADMIN", active: false }));
    await expect(requireAdmin()).rejects.toBeInstanceOf(AccountDeactivatedError);
  });

  it("throws UnauthorizedError (not Forbidden) when nobody is signed in", async () => {
    mockAuth.mockResolvedValue(null);
    await expect(requireAdmin()).rejects.toBeInstanceOf(UnauthorizedError);
  });
});
