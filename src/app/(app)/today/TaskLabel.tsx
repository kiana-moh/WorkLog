import type { TaskView } from "@/lib/services/timesheet.service";

/*
 * Renders a task's identity: a GitHub issue as "repo #number title" (the
 * number + title linking to the issue), or the free-text description. Shared
 * component — no interactivity.
 */
export function TaskLabel({ task }: { task: TaskView }) {
  if (task.kind === "GITHUB_ISSUE") {
    const label = `#${task.issueNumber ?? "?"} ${task.issueTitle ?? ""}`.trim();
    return (
      <span className="inline-flex flex-wrap items-baseline gap-x-2">
        {task.repo && <span className="text-tertiary">{task.repo}</span>}
        {task.issueUrl ? (
          <a
            href={task.issueUrl}
            target="_blank"
            rel="noreferrer"
            className="text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {label}
          </a>
        ) : (
          <span className="text-primary">{label}</span>
        )}
      </span>
    );
  }
  return <span className="text-primary">{task.description ?? "Free-text task"}</span>;
}
