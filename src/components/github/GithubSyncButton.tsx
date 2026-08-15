"use client";
// Client: an on-demand GitHub issue-cache refresh, shared by the admin sync
// page ("panel") and the employee dashboard ("compact"). Posts to the shared
// /api/github/sync endpoint (requireUser + 1/min rate limit; same one the cron
// and the issue picker use). No business logic lives here.
import { useState } from "react";
import { ArrowClockwise16Regular, ArrowClockwise20Regular } from "@fluentui/react-icons";
import { Button } from "@/components/ui/Button";
import { StatusIndicator } from "@/components/ui/StatusIndicator";
import { useToast } from "@/components/ui/Toast";

interface SyncSummary {
  ok: boolean;
  fetched: number;
  upserted: number;
  closed: number;
  error?: string;
}

type Outcome =
  | { kind: "idle" }
  | { kind: "synced"; summary: SyncSummary }
  | { kind: "outage"; message: string }
  | { kind: "error"; message: string };

function errorMessageOf(body: unknown): string | null {
  if (body && typeof body === "object" && "error" in body) {
    const err = (body as { error?: unknown }).error;
    if (err && typeof err === "object" && "message" in err) {
      return String((err as { message?: unknown }).message ?? "");
    }
  }
  return null;
}

/** Runs the sync POST and returns a normalized outcome. */
async function runSync(): Promise<Outcome> {
  const res = await fetch("/api/github/sync", { method: "POST" });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    return { kind: "error", message: errorMessageOf(body) ?? "The refresh could not be completed." };
  }
  const summary = body as SyncSummary;
  return summary.ok
    ? { kind: "synced", summary }
    : { kind: "outage", message: summary.error ?? "GitHub was unavailable." };
}

export function GithubSyncButton({ variant = "panel" }: { variant?: "panel" | "compact" }) {
  const { show } = useToast();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>({ kind: "idle" });

  async function refresh() {
    if (busy) return;
    setBusy(true);
    try {
      const result = await runSync();
      setOutcome(result);
      if (variant === "compact") {
        // The dashboard has no room for an inline result; use a toast.
        if (result.kind === "synced") {
          show(`Issues refreshed — ${result.summary.fetched} open.`, "success");
        } else if (result.kind === "outage") {
          show(`GitHub was unavailable: ${result.message} Cache unchanged.`, "warning");
        } else if (result.kind === "error") {
          show(result.message, "critical");
        }
      }
    } finally {
      setBusy(false);
    }
  }

  if (variant === "compact") {
    return (
      <Button
        size="small"
        variant="secondary"
        icon={<ArrowClockwise16Regular />}
        loading={busy}
        onClick={refresh}
      >
        Sync issues
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-body text-secondary">
        Refresh the local cache of open GitHub issues. This runs automatically every night at 02:00
        in the configured timezone; use this to pull a mid-day change immediately.
      </p>
      <div>
        <Button icon={<ArrowClockwise20Regular />} loading={busy} onClick={refresh}>
          Refresh from GitHub
        </Button>
      </div>
      {outcome.kind === "synced" && (
        <StatusIndicator
          status="success"
          label={`Fetched ${outcome.summary.fetched} open issues. ${outcome.summary.upserted} updated, ${outcome.summary.closed} closed.`}
        />
      )}
      {outcome.kind === "outage" && (
        <StatusIndicator
          status="warning"
          label={`GitHub was unavailable: ${outcome.message} The cached list is unchanged.`}
        />
      )}
      {outcome.kind === "error" && <StatusIndicator status="critical" label={outcome.message} />}
    </div>
  );
}
