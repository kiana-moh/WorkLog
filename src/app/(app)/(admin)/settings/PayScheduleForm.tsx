"use client";
// Client: owns the schedule form state, a live pay-period preview (computed by
// the same pure payPeriod.ts the server uses), and the PUT request lifecycle.
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { StatusIndicator } from "@/components/ui/StatusIndicator";
import { type PaySchedule, periodContaining } from "@/lib/payPeriod";
import type { PayScheduleRecord } from "@/lib/services/ports";
import { formatPeriodLabel } from "../../admin/period";

const INPUT =
  "h-control rounded border border-default bg-surface-raised px-2 text-body text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

type Outcome = { kind: "idle" } | { kind: "saved" } | { kind: "error"; message: string };

function errorMessageOf(body: unknown): string | null {
  if (body && typeof body === "object" && "error" in body) {
    const err = (body as { error?: unknown }).error;
    if (err && typeof err === "object" && "message" in err) {
      return String((err as { message?: unknown }).message ?? "");
    }
  }
  return null;
}

export function PayScheduleForm({
  initial,
  today,
}: {
  initial: PayScheduleRecord | null;
  today: string;
}) {
  const router = useRouter();
  const [frequency, setFrequency] = useState<"BIWEEKLY" | "MONTHLY">(
    initial?.frequency ?? "BIWEEKLY",
  );
  const [anchorPayday, setAnchorPayday] = useState(initial?.anchorPayday ?? today);
  const [dayOfMonth, setDayOfMonth] = useState(initial?.dayOfMonth ?? 15);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>({ kind: "idle" });

  // A live preview of the current pay period from the in-progress form values.
  const preview = useMemo(() => {
    try {
      const schedule: PaySchedule =
        frequency === "BIWEEKLY"
          ? { frequency: "BIWEEKLY", anchorPayday }
          : { frequency: "MONTHLY", dayOfMonth };
      const p = periodContaining(schedule, today);
      return `${formatPeriodLabel(p)} · pays ${p.payday}`;
    } catch {
      return null;
    }
  }, [frequency, anchorPayday, dayOfMonth, today]);

  async function save() {
    if (busy) return;
    setBusy(true);
    setOutcome({ kind: "idle" });
    try {
      const body =
        frequency === "BIWEEKLY"
          ? { frequency, anchorPayday }
          : { frequency, dayOfMonth };
      const res = await fetch("/api/admin/pay-schedule", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const errBody: unknown = await res.json().catch(() => null);
        setOutcome({ kind: "error", message: errorMessageOf(errBody) ?? "Could not save." });
        return;
      }
      setOutcome({ kind: "saved" });
      router.refresh(); // dashboards re-resolve against the new schedule
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Pay schedule">
      <div className="flex flex-col gap-4">
        <p className="text-body text-secondary">
          The payday is the last day of the period it pays. Pick how often people are paid and the
          day that closes each period.
        </p>

        <fieldset className="flex flex-col gap-2">
          <legend className="text-caption uppercase tracking-wide text-tertiary">Frequency</legend>
          <label className="flex items-center gap-2 text-body text-primary">
            <input
              type="radio"
              name="frequency"
              checked={frequency === "BIWEEKLY"}
              onChange={() => setFrequency("BIWEEKLY")}
            />
            Biweekly (every 14 days)
          </label>
          <label className="flex items-center gap-2 text-body text-primary">
            <input
              type="radio"
              name="frequency"
              checked={frequency === "MONTHLY"}
              onChange={() => setFrequency("MONTHLY")}
            />
            Monthly (a fixed day each month)
          </label>
        </fieldset>

        {frequency === "BIWEEKLY" ? (
          <label className="flex flex-col gap-1">
            <span className="text-caption uppercase tracking-wide text-tertiary">Anchor payday</span>
            <input
              type="date"
              className={INPUT}
              value={anchorPayday}
              onChange={(e) => setAnchorPayday(e.target.value)}
            />
            <span className="text-caption text-tertiary">
              14-day periods are counted off this date, in both directions.
            </span>
          </label>
        ) : (
          <label className="flex flex-col gap-1">
            <span className="text-caption uppercase tracking-wide text-tertiary">
              Payday day-of-month
            </span>
            <input
              type="number"
              min={1}
              max={31}
              className={`${INPUT} w-24`}
              value={dayOfMonth}
              onChange={(e) => setDayOfMonth(Number(e.target.value))}
            />
            <span className="text-caption text-tertiary">
              Clamps to the month end for short months (e.g. 31 pays Feb 28/29).
            </span>
          </label>
        )}

        {preview && (
          <p className="rounded border border-subtle bg-surface-raised px-3 py-2 text-body text-secondary">
            Current period: <span className="text-primary">{preview}</span>
          </p>
        )}

        <div className="flex items-center gap-3">
          <Button loading={busy} onClick={save}>
            Save schedule
          </Button>
          {outcome.kind === "saved" && <StatusIndicator status="success" label="Saved." />}
          {outcome.kind === "error" && (
            <StatusIndicator status="critical" label={outcome.message} />
          )}
        </div>
      </div>
    </Card>
  );
}
