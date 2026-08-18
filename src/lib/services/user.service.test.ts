import { describe, expect, it, vi } from "vitest";
import type { Caller } from "./authz";
import { ForbiddenError, UserNotFoundError } from "./errors";
import type { PayrollUser, TxRepos, UnitOfWork, UserRecord } from "./ports";
import { createUserService } from "./user.service";

const ADMIN: Caller = { id: "admin_1", role: "ADMIN" };

function makeUser(over: Partial<UserRecord> = {}): UserRecord {
  return {
    id: "user_1",
    role: "EMPLOYEE",
    active: true,
    name: "Sam",
    email: "sam@example.test",
    ...over,
  };
}

function makeService(before: UserRecord | null) {
  const users = {
    findById: vi.fn(async () => before),
    setActive: vi.fn(async (id: string, active: boolean) =>
      makeUser({ ...(before ?? makeUser()), id, active }),
    ),
    setRate: vi.fn(
      async (id: string, rateCents: number | null): Promise<PayrollUser> => ({
        id,
        name: before?.name ?? null,
        role: before?.role ?? "EMPLOYEE",
        rateCents,
      }),
    ),
  };
  const audit = { append: vi.fn(async () => undefined) };
  const uowRun = vi.fn(async (fn: (tx: TxRepos) => Promise<unknown>) =>
    fn({ users, audit } as unknown as TxRepos),
  );
  const uow: UnitOfWork = { run: uowRun as UnitOfWork["run"] };
  const service = createUserService({ uow });
  return { users, audit, service };
}

describe("setUserActive", () => {
  it("deactivates a user and writes a before/after audit row", async () => {
    const f = makeService(makeUser({ active: true }));

    const updated = await f.service.setUserActive("user_1", false, "admin_1");

    expect(f.users.setActive).toHaveBeenCalledExactlyOnceWith("user_1", false);
    expect(f.audit.append).toHaveBeenCalledExactlyOnceWith({
      entityType: "User",
      entityId: "user_1",
      action: "UPDATE",
      actorId: "admin_1",
      changes: { before: { active: true }, after: { active: false } },
    });
    expect(updated.active).toBe(false);
  });

  it("reactivates a deactivated user and audits the change", async () => {
    const f = makeService(makeUser({ active: false }));

    await f.service.setUserActive("user_1", true, "admin_1");

    expect(f.users.setActive).toHaveBeenCalledExactlyOnceWith("user_1", true);
    expect(f.audit.append).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        changes: { before: { active: false }, after: { active: true } },
      }),
    );
  });

  it("is a no-op (no write, no audit) when the flag already has the value", async () => {
    const f = makeService(makeUser({ active: true }));

    const result = await f.service.setUserActive("user_1", true, "admin_1");

    expect(f.users.setActive).not.toHaveBeenCalled();
    expect(f.audit.append).not.toHaveBeenCalled();
    expect(result.active).toBe(true);
  });

  it("throws UserNotFoundError and writes nothing when the user does not exist", async () => {
    const f = makeService(null);

    await expect(
      f.service.setUserActive("ghost", false, "admin_1"),
    ).rejects.toBeInstanceOf(UserNotFoundError);
    expect(f.users.setActive).not.toHaveBeenCalled();
    expect(f.audit.append).not.toHaveBeenCalled();
  });
});

describe("setRate", () => {
  it("sets the rate and writes an audit row for an admin", async () => {
    const f = makeService(makeUser());

    const updated = await f.service.setRate(ADMIN, "user_1", 3000);

    expect(f.users.setRate).toHaveBeenCalledExactlyOnceWith("user_1", 3000);
    expect(f.audit.append).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ entityType: "User", action: "UPDATE", actorId: "admin_1" }),
    );
    expect(updated.rateCents).toBe(3000);
  });

  it("clears the rate with null", async () => {
    const f = makeService(makeUser());
    const updated = await f.service.setRate(ADMIN, "user_1", null);
    expect(f.users.setRate).toHaveBeenCalledExactlyOnceWith("user_1", null);
    expect(updated.rateCents).toBeNull();
  });

  it("rejects a non-admin caller and writes nothing", async () => {
    const f = makeService(makeUser());
    await expect(
      f.service.setRate({ id: "user_1", role: "EMPLOYEE" }, "user_1", 3000),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(f.users.setRate).not.toHaveBeenCalled();
    expect(f.audit.append).not.toHaveBeenCalled();
  });

  it("throws UserNotFoundError when the user does not exist", async () => {
    const f = makeService(null);
    await expect(f.service.setRate(ADMIN, "ghost", 3000)).rejects.toBeInstanceOf(
      UserNotFoundError,
    );
    expect(f.users.setRate).not.toHaveBeenCalled();
  });
});
