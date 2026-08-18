import { PageHeader } from "@/components/ui/PageHeader";
import { GithubSyncPanel } from "./GithubSyncPanel";

export default function GithubSyncPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="GitHub sync"
        description="Refresh the cached list of open GitHub issues that drives the task picker."
      />
      <GithubSyncPanel />
    </div>
  );
}
