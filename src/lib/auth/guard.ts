import { auth } from "@/lib/auth/config";
import { env } from "@/lib/env";
import { userRepo } from "@/lib/repositories/user.repo";
import {
  AccountDeactivatedError,
  ForbiddenError,
  UnauthorizedError,
} from "@/lib/services/errors";

export interface AuthenticatedUser {
  id: string;
  role: "ADMIN" | "EMPLOYEE";
  /** Informational only; id and role are the security-relevant fields. */
  name: string | null;
  email: string | null;
}

/**
 * Development-only fallback so the API can be exercised locally without
 * completing the full Entra OAuth flow. It is:
 *   - hard-gated to NODE_ENV === "development" (impossible in production), and
 *   - a no-op unless DEV_FAKE_USER_ID is explicitly set, and
 *   - announced with a loud banner at startup (see instrumentation.ts).
 * It only applies when there is no real session; a real session always wins.
 */
function devFallbackUser(): AuthenticatedUser | null {
  if (env.NODE_ENV !== "development" || !env.DEV_FAKE_USER_ID) {
    return null;
  }
  return {
    id: env.DEV_FAKE_USER_ID,
    role: env.DEV_FAKE_USER_ROLE ?? "EMPLOYEE",
    name: "Dev Fallback User",
    email: null,
  };
}

type Resolution = AuthenticatedUser | "deactivated" | null;

/**
 * Resolves the caller from the DB-backed session (or the dev fallback). The
 * NextAuth session only proves *who* is calling; role and active status are
 * read fresh from the database, so authorization is DB-authoritative and a
 * stale session cannot bypass a role change or a deactivation.
 */
async function resolveCaller(): Promise<Resolution> {
  const session = await auth();
  if (session?.user?.id) {
    const user = await userRepo.findById(session.user.id);
    if (!user) {
      // Valid session but no user row — anomalous (users are never deleted).
      return null;
    }
    if (!user.active) {
      return "deactivated";
    }
    return { id: user.id, role: user.role, name: user.name, email: user.email };
  }
  // Dev fallback is exempt from the DB active check (development only).
  return devFallbackUser();
}

/**
 * Returns the authenticated user or throws — UnauthorizedError (→ 401) when not
 * signed in, AccountDeactivatedError (→ 403) when the account is deactivated.
 * API route handlers call this first, before validating input or touching data.
 */
export async function requireUser(): Promise<AuthenticatedUser> {
  const resolved = await resolveCaller();
  if (resolved === null) {
    throw new UnauthorizedError();
  }
  if (resolved === "deactivated") {
    throw new AccountDeactivatedError();
  }
  return resolved;
}

/**
 * Non-throwing variant for the UI shell: returns the active user, or null when
 * unauthenticated or deactivated (the caller redirects to sign-in). Never
 * exposes a deactivated user to a rendered page.
 */
export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
  const resolved = await resolveCaller();
  return resolved === null || resolved === "deactivated" ? null : resolved;
}

/**
 * Like requireUser, but additionally requires the ADMIN role — enforced against
 * the real persisted role. Throws UnauthorizedError (401) if not signed in, or
 * ForbiddenError (403) if signed in without admin rights.
 */
export async function requireAdmin(): Promise<AuthenticatedUser> {
  const user = await requireUser();
  if (user.role !== "ADMIN") {
    throw new ForbiddenError("Administrator access required");
  }
  return user;
}
