import Link from "next/link";
import { Alert20Regular } from "@fluentui/react-icons";
import { Badge } from "../ui/Badge";

/*
 * Top-bar attention indicator: the count of items requiring admin action, in
 * the critical token. Rendered by TopBar only when the count is greater than
 * zero, and only for admins. Links to the attention queue.
 */
export function AttentionBadge({ count }: { count: number }) {
  return (
    <Link
      href="/admin/attention"
      aria-label={`Attention queue: ${count} items require review`}
      className="inline-flex h-control items-center gap-2 rounded px-2 text-secondary hover:bg-surface-raised hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <Alert20Regular aria-hidden />
      <Badge variant="critical">{count}</Badge>
    </Link>
  );
}
