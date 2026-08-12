import { describe, expect, it } from "vitest";
import { serializeAdminUser, serializeMe } from "./serializers";

describe("serializeMe", () => {
  it("returns exactly id/role/name/email", () => {
    const out = serializeMe({ id: "u1", role: "EMPLOYEE", name: "Sam", email: "sam@example.test" });
    expect(out).toEqual({ id: "u1", role: "EMPLOYEE", name: "Sam", email: "sam@example.test" });
  });

  it("never emits rateCents, even when the source carries pay data", () => {
    const out = serializeMe({
      id: "u1",
      role: "EMPLOYEE",
      name: "Sam",
      email: "sam@example.test",
      active: true,
      rateCents: 999999,
    });
    expect(out).not.toHaveProperty("rateCents");
    expect(Object.keys(out).sort()).toEqual(["email", "id", "name", "role"]);
  });
});

describe("serializeAdminUser", () => {
  it("returns id/role/active/name/email and strips rateCents", () => {
    const out = serializeAdminUser({
      id: "u1",
      role: "ADMIN",
      active: false,
      name: "Ada",
      email: "ada@example.test",
      rateCents: 5000,
    });
    expect(out).toEqual({
      id: "u1",
      role: "ADMIN",
      active: false,
      name: "Ada",
      email: "ada@example.test",
    });
    expect(out).not.toHaveProperty("rateCents");
  });
});
