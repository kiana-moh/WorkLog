import { ForbiddenError } from "./errors";
import type { RoleValue } from "./ports";

/**
 * The authenticated principal making a request. Always constructed from the
 * DB-backed session (see requireUser) — never from client-supplied input.
 */
export interface Caller {
  id: string;
  role: RoleValue;
}

/**
 * The single, canonical data-access scoping rule for Worklog:
 *
 *   - an ADMIN may access any user's rows;
 *   - an EMPLOYEE may access only their own (resourceUserId === caller.id).
 *
 * Throws ForbiddenError (→ HTTP 403) otherwise. Call this everywhere a resource
 * is identified by a client-supplied id (a task id, interval id, …) before
 * reading or mutating it, so ownership is one consistent, testable check rather
 * than ad-hoc `if` statements. When the id is instead derived solely from the
 * session, no check is needed — the scoping is guaranteed by construction.
 */
export function assertOwnershipOrAdmin(resourceUserId: string, caller: Caller): void {
  if (caller.role === "ADMIN") return;
  if (resourceUserId === caller.id) return;
  throw new ForbiddenError("You do not have access to this resource");
}
