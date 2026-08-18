// The admin sync page delegates to the shared control (panel variant). Kept as
// a named wrapper so the page import is unchanged and the component name still
// reads as a "panel" at the call site.
import { GithubSyncButton } from "@/components/github/GithubSyncButton";

export function GithubSyncPanel() {
  return <GithubSyncButton variant="panel" />;
}
