import type { RoleValue } from "@/lib/services/ports";

/**
 * Response serializers for user objects — the ONE boundary where a User is
 * turned into a response payload.
 *
 * rateCents (and any future pay figure) is payroll-sensitive and admin-only; it
 * must never appear in a response. These serializers WHITELIST output fields, so
 * even if a richer user object (one carrying rateCents) is passed in, the
 * sensitive fields are structurally dropped. The input type intentionally
 * permits rateCents precisely so this guarantee is testable.
 */
interface SerializableUser {
  id: string;
  role: RoleValue;
  name: string | null;
  email: string | null;
  active?: boolean;
  /** Permitted on input, never emitted. */
  rateCents?: number | null;
}

export interface MeResponse {
  id: string;
  role: RoleValue;
  name: string | null;
  email: string | null;
}

/** Self view for /api/me. Never includes rate/pay — not even for one's own record. */
export function serializeMe(user: SerializableUser): MeResponse {
  return { id: user.id, role: user.role, name: user.name, email: user.email };
}

export interface AdminUserView {
  id: string;
  role: RoleValue;
  active: boolean;
  name: string | null;
  email: string | null;
}

/**
 * Admin view of a user (e.g. the active-toggle response). Still excludes
 * rateCents: rate is surfaced only by a dedicated future pay endpoint, never
 * incidentally.
 */
export function serializeAdminUser(user: SerializableUser & { active: boolean }): AdminUserView {
  return {
    id: user.id,
    role: user.role,
    active: user.active,
    name: user.name,
    email: user.email,
  };
}
