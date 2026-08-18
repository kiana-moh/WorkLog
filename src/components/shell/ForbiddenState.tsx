import { LockClosed20Regular } from "@fluentui/react-icons";
import { EmptyState } from "../ui/EmptyState";

/*
 * The 403 state rendered by the admin layout when a non-admin reaches an admin
 * page. Admin routes render this rather than redirecting silently, so the state
 * is explicit. (The API guards remain the actual protection.)
 */
export function ForbiddenState() {
  return (
    <EmptyState
      icon={<LockClosed20Regular />}
      description="403 — administrator access required. This page is restricted to administrators."
    />
  );
}
