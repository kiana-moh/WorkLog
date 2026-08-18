import { prisma } from "@/lib/db";
import type { PayrollUser, UserRecord } from "@/lib/services/ports";
import type { Db } from "./db-client";

/**
 * Thin data access for User. Used by the auth guard (DB-authoritative role +
 * active check) and by admin active-flag management. Users are never deleted.
 */
export function makeUserRepo(db: Db) {
  return {
    findById(id: string): Promise<UserRecord | null> {
      return db.user.findUnique({
        where: { id },
        select: { id: true, role: true, active: true, name: true, email: true },
      });
    },

    setActive(id: string, active: boolean): Promise<UserRecord> {
      return db.user.update({
        where: { id },
        data: { active },
        select: { id: true, role: true, active: true, name: true, email: true },
      });
    },

    /** Sets the admin-only hourly rate (integer cents), or clears it with null.
     *  Returns the rate-bearing shape (never selected on the auth path). */
    setRate(id: string, rateCents: number | null): Promise<PayrollUser> {
      return db.user.update({
        where: { id },
        data: { rateCents },
        select: { id: true, name: true, role: true, rateCents: true },
      });
    },

    async listAllIds(): Promise<string[]> {
      const rows = await db.user.findMany({ select: { id: true } });
      return rows.map((row) => row.id);
    },

    /** id + name for every user (name may be null), for admin displays that
     *  label rows by person. Carries no rate — safe outside the pay service. */
    listNames(): Promise<{ id: string; name: string | null }[]> {
      return db.user.findMany({
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      });
    },

    // --- rate-bearing reads: used ONLY by the admin pay service ---

    /** A user with their (admin-only) rate. Distinct from findById, which never
     *  selects rateCents so the auth path can't leak it. */
    findWithRate(userId: string): Promise<PayrollUser | null> {
      return db.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, role: true, rateCents: true },
      });
    },

    /** Active users with their rates, for the whole-company payroll view. */
    listActiveWithRates(): Promise<PayrollUser[]> {
      return db.user.findMany({
        where: { active: true },
        select: { id: true, name: true, role: true, rateCents: true },
        orderBy: { name: "asc" },
      });
    },
  };
}

/** Default instance bound to the root client. */
export const userRepo = makeUserRepo(prisma);
