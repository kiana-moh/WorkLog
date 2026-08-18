"use client";
// Client: a modal task selector with three paths (GitHub issue / free text /
// resume). Uses the native <dialog> element for a built-in focus trap and
// Escape-to-close. Issue and task lists load when the dialog opens (secondary
// data — the page's initial state is still server-rendered).
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Add20Regular,
  ArrowClockwise16Regular,
  BranchCompare20Regular,
  Dismiss24Regular,
  History20Regular,
  Search16Regular,
  TextField20Regular,
} from "@fluentui/react-icons";
import { Button } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { getJson, postJson } from "./api";
import { Segmented } from "./Segmented";
import { useSubmit } from "./useSubmit";

type Mode = "github" | "free" | "resume";

interface IssueRow {
  repo: string;
  issueNumber: number;
  title: string;
  url: string;
}

interface TaskRow {
  id: string;
  kind: "GITHUB_ISSUE" | "FREE_TEXT";
  githubRepo: string | null;
  githubIssueNumber: number | null;
  githubIssueTitle: string | null;
  githubIssueUrl: string | null;
  description: string | null;
}

export function TaskSelectorDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { busy, submit } = useSubmit();
  const { show } = useToast();

  const [mode, setMode] = useState<Mode>("github");
  const [query, setQuery] = useState("");
  const [description, setDescription] = useState("");

  const [issues, setIssues] = useState<IssueRow[] | null>(null);
  const [issuesError, setIssuesError] = useState<string | null>(null);
  const [tasks, setTasks] = useState<TaskRow[] | null>(null);
  const [tasksError, setTasksError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Re-fetch just the issue list from the local cache (used after an on-demand
  // GitHub refresh). Kept separate from the on-open loader, which also loads
  // the resume-task list.
  const reloadIssues = useCallback(async () => {
    setIssues(null);
    setIssuesError(null);
    const iss = await getJson<{ issues: IssueRow[] }>("/api/github/issues");
    if (iss.ok) setIssues(iss.data?.issues ?? []);
    else setIssuesError(iss.error?.message ?? "The issue list could not be loaded.");
  }, []);

  // On-demand refresh: any authenticated user may trigger a sync (rate-limited
  // server-side to one per minute), then the picker reloads from the refreshed
  // cache. A 429 or other failure surfaces the server's literal message.
  const refreshFromGitHub = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const res = await postJson("/api/github/sync");
      if (!res.ok) {
        show(res.error?.message ?? "The issue list could not be refreshed.", "critical");
        return;
      }
      await reloadIssues();
      show("Issue list refreshed.", "success");
    } finally {
      setRefreshing(false);
    }
  }, [refreshing, reloadIssues, show]);

  // Drive the native modal from the `open` prop.
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Load the issue and task lists each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    setMode("github");
    setQuery("");
    setDescription("");
    setIssues(null);
    setIssuesError(null);
    setTasks(null);
    setTasksError(null);

    let cancelled = false;
    void (async () => {
      const [iss, tsk] = await Promise.all([
        getJson<{ issues: IssueRow[] }>("/api/github/issues"),
        getJson<{ tasks: TaskRow[] }>("/api/work/tasks?status=ACTIVE"),
      ]);
      if (cancelled) return;
      if (iss.ok) setIssues(iss.data?.issues ?? []);
      else setIssuesError(iss.error?.message ?? "The issue list could not be loaded.");
      if (tsk.ok) setTasks(tsk.data?.tasks ?? []);
      else setTasksError(tsk.error?.message ?? "Your tasks could not be loaded.");
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  const q = query.trim().toLowerCase();
  const filteredIssues = (issues ?? []).filter(
    (i) =>
      q === "" ||
      i.title.toLowerCase().includes(q) ||
      String(i.issueNumber).includes(q) ||
      i.repo.toLowerCase().includes(q),
  );

  const startIssue = (i: IssueRow) =>
    submit(
      () =>
        postJson("/api/work/start", {
          kind: "GITHUB_ISSUE",
          githubRepo: i.repo,
          githubIssueNumber: i.issueNumber,
          githubIssueTitle: i.title,
          githubIssueUrl: i.url,
        }),
      { onSuccess: onClose },
    );

  const startFreeText = () =>
    submit(
      () => postJson("/api/work/start", { kind: "FREE_TEXT", description: description.trim() }),
      { onSuccess: onClose },
    );

  const resumeTask = (t: TaskRow) =>
    submit(() => postJson("/api/work/start", { existingTaskId: t.id }), {
      onSuccess: onClose,
    });

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={onClose}
      aria-label="Start work"
      className="max-h-[80vh] w-[min(92vw,560px)] rounded-card border border-default bg-surface p-0 text-secondary shadow-flyout"
    >
      <div className="flex max-h-[80vh] flex-col">
        <header className="flex items-center justify-between border-b border-subtle px-4 py-3">
          <h2 className="text-subheading font-semibold text-primary">Start work</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded text-tertiary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Dismiss24Regular aria-hidden />
          </button>
        </header>

        <div className="border-b border-subtle px-4 py-3">
          <Segmented
            ariaLabel="Task source"
            value={mode}
            onChange={setMode}
            options={[
              { value: "github", label: "GitHub issue", icon: <BranchCompare20Regular aria-hidden /> },
              { value: "free", label: "Free text", icon: <TextField20Regular aria-hidden /> },
              { value: "resume", label: "Resume", icon: <History20Regular aria-hidden /> },
            ]}
          />
        </div>

        <div className="min-h-[280px] overflow-y-auto p-4">
          {mode === "github" && (
            <GitHubTab
              issues={issues}
              error={issuesError}
              filtered={filteredIssues}
              query={query}
              onQuery={setQuery}
              busy={busy}
              onSelect={startIssue}
              onRefresh={refreshFromGitHub}
              refreshing={refreshing}
            />
          )}
          {mode === "free" && (
            <FreeTextTab
              description={description}
              onDescription={setDescription}
              busy={busy}
              onSubmit={startFreeText}
            />
          )}
          {mode === "resume" && (
            <ResumeTab tasks={tasks} error={tasksError} busy={busy} onSelect={resumeTask} />
          )}
        </div>
      </div>
    </dialog>
  );
}

function GitHubTab({
  issues,
  error,
  filtered,
  query,
  onQuery,
  busy,
  onSelect,
  onRefresh,
  refreshing,
}: {
  issues: IssueRow[] | null;
  error: string | null;
  filtered: IssueRow[];
  query: string;
  onQuery: (v: string) => void;
  busy: boolean;
  onSelect: (i: IssueRow) => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  // The refresh control stays available even when the cached list failed to
  // load — refreshing is exactly how a user recovers from a stale/empty cache.
  const refreshButton = (
    <Button
      variant="secondary"
      icon={<ArrowClockwise16Regular />}
      loading={refreshing}
      onClick={onRefresh}
    >
      Refresh from GitHub
    </Button>
  );

  if (error) {
    return (
      <div className="flex flex-col gap-3">
        <ErrorState
          description={`GitHub issues could not be loaded — ${error} Use free text or resume a task instead.`}
        />
        <div>{refreshButton}</div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <label className="flex flex-1 items-center gap-2 rounded border border-default bg-surface-raised px-2">
          <Search16Regular aria-hidden className="text-tertiary" />
          <input
            type="text"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder="Filter by title, number, or repository"
            aria-label="Filter issues"
            className="h-control w-full bg-transparent text-body text-primary placeholder:text-tertiary focus:outline-none"
          />
        </label>
        {refreshButton}
      </div>
      {issues === null ? (
        <SkeletonRows />
      ) : filtered.length === 0 ? (
        <EmptyState description={query ? "No issues match the filter." : "No open issues in the cache."} />
      ) : (
        <ul className="flex flex-col gap-1">
          {filtered.map((i) => (
            <li key={`${i.repo}#${i.issueNumber}`}>
              <RowButton disabled={busy} onClick={() => onSelect(i)}>
                <span className="block text-body text-primary">
                  #{i.issueNumber} {i.title}
                </span>
                <span className="block text-caption text-tertiary">{i.repo}</span>
              </RowButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FreeTextTab({
  description,
  onDescription,
  busy,
  onSubmit,
}: {
  description: string;
  onDescription: (v: string) => void;
  busy: boolean;
  onSubmit: () => void;
}) {
  const trimmed = description.trim();
  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1">
        <span className="text-caption text-tertiary">Description</span>
        <input
          type="text"
          value={description}
          onChange={(e) => onDescription(e.target.value)}
          maxLength={500}
          placeholder="Describe the work"
          aria-label="Task description"
          className="h-control rounded border border-default bg-surface-raised px-2 text-body text-primary placeholder:text-tertiary focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        />
      </label>
      <div>
        <Button icon={<Add20Regular />} disabled={trimmed.length === 0} loading={busy} onClick={onSubmit}>
          Start work
        </Button>
      </div>
    </div>
  );
}

function ResumeTab({
  tasks,
  error,
  busy,
  onSelect,
}: {
  tasks: TaskRow[] | null;
  error: string | null;
  busy: boolean;
  onSelect: (t: TaskRow) => void;
}) {
  if (error) {
    return <ErrorState description={`Your tasks could not be loaded — ${error}`} />;
  }
  if (tasks === null) {
    return <SkeletonRows />;
  }
  if (tasks.length === 0) {
    return <EmptyState description="No active tasks to resume." />;
  }
  return (
    <ul className="flex flex-col gap-1">
      {tasks.map((t) => (
        <li key={t.id}>
          <RowButton disabled={busy} onClick={() => onSelect(t)}>
            {t.kind === "GITHUB_ISSUE" ? (
              <>
                <span className="block text-body text-primary">
                  #{t.githubIssueNumber} {t.githubIssueTitle}
                </span>
                <span className="block text-caption text-tertiary">{t.githubRepo}</span>
              </>
            ) : (
              <span className="block text-body text-primary">{t.description}</span>
            )}
          </RowButton>
        </li>
      ))}
    </ul>
  );
}

function RowButton({
  children,
  disabled,
  onClick,
}: {
  children: React.ReactNode;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "w-full rounded border border-subtle bg-surface px-3 py-2 text-left",
        "hover:bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
        "disabled:cursor-not-allowed disabled:opacity-50",
      )}
    >
      {children}
    </button>
  );
}

function SkeletonRows() {
  return (
    <div className="flex flex-col gap-1">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-[52px] w-full" />
      ))}
    </div>
  );
}
