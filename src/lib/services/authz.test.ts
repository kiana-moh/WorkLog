import { describe, expect, it } from "vitest";
import { assertOwnershipOrAdmin, type Caller } from "./authz";
import { ForbiddenError } from "./errors";

const employee: Caller = { id: "u1", role: "EMPLOYEE" };
const admin: Caller = { id: "a1", role: "ADMIN" };

describe("assertOwnershipOrAdmin", () => {
  it("allows an employee to access their own rows", () => {
    expect(() => assertOwnershipOrAdmin("u1", employee)).not.toThrow();
  });

  it("throws ForbiddenError when an employee accesses another user's rows", () => {
    expect(() => assertOwnershipOrAdmin("someone_else", employee)).toThrow(ForbiddenError);
  });

  it("allows an admin to access any user's rows (own or others)", () => {
    expect(() => assertOwnershipOrAdmin("a1", admin)).not.toThrow();
    expect(() => assertOwnershipOrAdmin("someone_else", admin)).not.toThrow();
  });

  it("uses the stable FORBIDDEN code (→ HTTP 403)", () => {
    try {
      assertOwnershipOrAdmin("someone_else", employee);
      expect.unreachable("should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenError);
      expect((error as ForbiddenError).code).toBe("FORBIDDEN");
    }
  });
});
