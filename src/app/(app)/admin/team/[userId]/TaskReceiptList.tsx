import { BranchCompare16Regular, Open16Regular, TextField16Regular } from "@fluentui/react-icons";
import { StatusIndicator } from "@/components/ui/StatusIndicator";
import type { TaskReceipt } from "@/lib/services/report.service";
import { formatMinutes } from "../../format";

/*
 * The "receipts": the task entries that explain how a day's clocked time was
 * spent. GitHub issues link out to the issue; free-text tasks show their text.
 * A manually edited finish time is marked with the same warning indicator used
 * everywhere else. Server-rendered — this is read-only.
 */
export function TaskReceiptList({ tasks }: { tasks: TaskReceipt[] }) {
  if (tasks.length === 0) {
    return (
      <p className="px-3 py-2 text-caption text-tertiary">No task entries logged for this day.</p>
    );
  }
  return (
    <ul className="flex flex-col">
      {tasks.map((t) => {
        const Icon = t.kind === "GITHUB_ISSUE" ? BranchCompare16Regular : TextField16Regular;
        return (
          <li
            key={t.intervalId}
            className="flex items-center gap-3 border-t border-subtle px-3 py-1.5 text-body first:border-t-0"
          >
            <span className="w-28 shrink-0 tabular-nums text-tertiary">
              {t.startLabel}–{t.finishLabel}
            </span>
            <span className="w-16 shrink-0 text-right tabular-nums text-tertiary">
              {formatMinutes(t.durationMinutes)}
            </span>
            <span className="flex min-w-0 flex-1 items-center gap-1.5">
              <Icon aria-hidden className="shrink-0 text-tertiary" />
              {t.kind === "GITHUB_ISSUE" && t.issueUrl ? (
                <a
                  href={t.issueUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-w-0 items-center gap-1 text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="truncate">{t.label}</span>
                  <Open16Regular aria-hidden className="shrink-0" />
                </a>
              ) : (
                <span className="truncate text-secondary">{t.label}</span>
              )}
            </span>
            {t.endedAtIsManual && (
              <StatusIndicator status="warning" label="Finish time edited" className="shrink-0" />
            )}
          </li>
        );
      })}
    </ul>
  );
}
