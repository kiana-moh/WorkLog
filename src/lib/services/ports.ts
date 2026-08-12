/**
 * Service-facing repository interfaces ("ports") and the record shapes they
 * traffic in. Services depend only on these; the Prisma-backed repositories
 * implement them structurally. Everything here is types — framework-free.
 *
 * Record shapes are the subset of columns the services reason about; real
 * Prisma rows carry extra fields (timestamps) and satisfy them structurally.
 */

export type RoleValue = "ADMIN" | "EMPLOYEE";

// ---------------------------------------------------------------------------
// Users (auth context + admin active-flag management)
// ---------------------------------------------------------------------------

export interface UserRecord {
  id: string;
  role: RoleValue;
  active: boolean;
  name: string | null;
  email: string | null;
}

export interface UserRepository {
  findById(id: string): Promise<UserRecord | null>;
  setActive(id: string, active: boolean): Promise<UserRecord>;
  /** Sets (or clears, with null) the admin-only hourly rate in integer cents.
   *  The DB CHECK `User_rateCents_nonnegative` backstops negative values. */
  setRate(id: string, rateCents: number | null): Promise<PayrollUser>;
}

// ---------------------------------------------------------------------------
// Pay (admin-only territory — these expose rate, so they are wired only into
// the pay service, never an employee-facing path)
// ---------------------------------------------------------------------------

export interface PayrollUser {
  id: string;
  name: string | null;
  /** Optional so existing fakes need not supply it; the admin dashboard uses it
   *  to scope its team/charts to employees (the raw pay API is unaffected). */
  role?: RoleValue;
  /** null = rate not yet set by an admin (surfaced as "rate unset", not $0). */
  rateCents: number | null;
}
