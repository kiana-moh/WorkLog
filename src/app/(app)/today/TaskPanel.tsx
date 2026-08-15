"use client";
// Client: opens the task selector dialog and runs the finish mutation. The
// server is authoritative; on success the panel refreshes.
import { useState } from "react";
import { Add20Regular, Stop20Regular } from "@fluentui/react-icons";
import { GithubSyncButton } from "@/components/github/GithubSyncButton";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { TodayState } from "@/lib/services/timesheet.service";
import { postJson } from "./api";
import { LiveDuration } from "./LiveDuration";
import { TaskLabel } from "./TaskLabel";
import { TaskSelectorDialog } from "./TaskSelectorDialog";
import { useSubmit } from "./useSubmit";

export function TaskPanel({
  clockedIn,
  running,
  serverNowIso,
}: {
  clockedIn: boolean;
  running: TodayState["running"];
  serverNowIso: string;
}) {
  const { busy, submit } = useSubmit();
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <Card title="Task" action={<GithubSyncButton variant="compact" />}>
      <div className="flex min-h-[140px] flex-col justify-between gap-4">
        {!clockedIn ? (
          <p className="text-body text-secondary">Clock in to log work against a task.</p>
        ) : running ? (
          <>
            <div className="flex flex-wrap gap-x-8 gap-y-3">
              <div className="min-w-0">
                <div className="text-caption text-tertiary">Running task</div>
                <div className="mt-0.5 text-body">
                  <TaskLabel task={running.task} />
                </div>
              </div>
              <div>
                <div className="text-caption text-tertiary">Elapsed</div>
                <div className="mt-0.5 text-heading font-semibold text-primary">
                  <LiveDuration startIso={running.startedAtIso} serverNowIso={serverNowIso} />
                </div>
              </div>
            </div>
            <div>
              <Button
                icon={<Stop20Regular />}
                loading={busy}
                onClick={() => submit(() => postJson("/api/work/finish"))}
              >
                Finish
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-body text-secondary">
              No task running. Start work to log time against a task.
            </p>
            <div>
              <Button icon={<Add20Regular />} onClick={() => setDialogOpen(true)}>
                Start work
              </Button>
            </div>
          </>
        )}
      </div>
      {clockedIn && (
        <TaskSelectorDialog open={dialogOpen} onClose={() => setDialogOpen(false)} />
      )}
    </Card>
  );
}
