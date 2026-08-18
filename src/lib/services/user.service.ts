import type { Caller } from "./authz";
import { ForbiddenError, UserNotFoundError } from "./errors";
import type { PayrollUser, UnitOfWork, UserRecord } from "./ports";

/**
 * Admin user management. Framework-free; the unit of work is injected so the
 * active-flag change and its audit row commit atomically.
 */
export interface UserServiceDeps {
  uow: UnitOfWork;
}

export function createUserService({ uow }: UserServiceDeps) {
  return {
    /**
     * Activates or deactivates a user. Deactivation is a payroll-relevant
     * action (a deactivated user is locked out — see the guard), so the change
     * and its AuditLog row are written in one transaction. A no-op toggle (the
     * flag already has the requested value) writes no audit row.
     */
    async setUserActive(
      userId: string,
      active: boolean,
      actorId: string,
    ): Promise<UserRecord> {
      return uow.run(async (tx) => {
        const before = await tx.users.findById(userId);
        if (!before) {
          throw new UserNotFoundError();
        }
        if (before.active === active) {
          return before;
        }

        const updated = await tx.users.setActive(userId, active);
        await tx.audit.append({
          entityType: "User",
          entityId: userId,
          action: "UPDATE",
          actorId,
          changes: {
            before: { active: before.active },
            after: { active },
          },
        });
        return updated;
      });
    },

    /**
     * Sets (or clears with null) an employee's hourly rate, in integer cents.
     * Admin-only (the route enforces requireAdmin; re-asserted here). The rate
     * change and its AuditLog row commit together; a no-op write is skipped.
     */
    async setRate(caller: Caller, userId: string, rateCents: number | null): Promise<PayrollUser> {
      if (caller.role !== "ADMIN") {
        throw new ForbiddenError("Administrator access required");
      }
      return uow.run(async (tx) => {
        const before = await tx.users.findById(userId);
        if (!before) {
          throw new UserNotFoundError();
        }
        const updated = await tx.users.setRate(userId, rateCents);
        await tx.audit.append({
          entityType: "User",
          entityId: userId,
          action: "UPDATE",
          actorId: caller.id,
          changes: { before: { rateCents: null }, after: { rateCents } },
        });
        return updated;
      });
    },
  };
}

export type UserService = ReturnType<typeof createUserService>;
