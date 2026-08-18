"use client";
// Client: per-employee hourly-rate editor. Each row saves independently to
// PUT /api/admin/users/[id]/rate; dollars in the input become integer cents.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { StatusIndicator } from "@/components/ui/StatusIndicator";

const INPUT =
  "h-control w-28 rounded border border-default bg-surface-raised px-2 text-body tabular-nums text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

interface Employee {
  id: string;
  name: string | null;
  rateCents: number | null;
}

function errorMessageOf(body: unknown): string | null {
  if (body && typeof body === "object" && "error" in body) {
    const err = (body as { error?: unknown }).error;
    if (err && typeof err === "object" && "message" in err) {
      return String((err as { message?: unknown }).message ?? "");
    }
  }
  return null;
}

function RateRow({ employee }: { employee: Employee }) {
  const router = useRouter();
  const [dollars, setDollars] = useState(
    employee.rateCents === null ? "" : (employee.rateCents / 100).toFixed(2),
  );
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: "idle" | "saved" } | { kind: "error"; message: string }>(
    { kind: "idle" },
  );

  async function save() {
    if (busy) return;
    const trimmed = dollars.trim();
    // Empty clears the rate; otherwise require a valid non-negative number.
    let rateCents: number | null;
    if (trimmed === "") {
      rateCents = null;
    } else {
      const value = Number(trimmed);
      if (!Number.isFinite(value) || value < 0) {
        setStatus({ kind: "error", message: "Enter a valid amount." });
        return;
      }
      rateCents = Math.round(value * 100);
    }
    setBusy(true);
    setStatus({ kind: "idle" });
    try {
      const res = await fetch(`/api/admin/users/${employee.id}/rate`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ rateCents }),
      });
      if (!res.ok) {
        const body: unknown = await res.json().catch(() => null);
        setStatus({ kind: "error", message: errorMessageOf(body) ?? "Could not save." });
        return;
      }
      setStatus({ kind: "saved" });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-3 border-b border-subtle py-2 last:border-0">
      <span className="flex-1 text-body text-primary">{employee.name ?? "Unnamed user"}</span>
      <span className="text-tertiary">$</span>
      <input
        className={INPUT}
        inputMode="decimal"
        placeholder="—"
        value={dollars}
        onChange={(e) => setDollars(e.target.value)}
        aria-label={`Hourly rate for ${employee.name ?? "employee"} in dollars`}
      />
      <span className="text-caption text-tertiary">/hr</span>
      <Button size="small" variant="secondary" loading={busy} onClick={save}>
        Save
      </Button>
      <span className="w-28">
        {status.kind === "saved" && <StatusIndicator status="success" label="Saved" />}
        {status.kind === "error" && <StatusIndicator status="critical" label={status.message} />}
      </span>
    </div>
  );
}

export function RatesForm({ employees }: { employees: Employee[] }) {
  return (
    <Card title="Employee rates">
      {employees.length === 0 ? (
        <p className="text-body text-tertiary">No active employees.</p>
      ) : (
        <div className="flex flex-col">
          {employees.map((e) => (
            <RateRow key={e.id} employee={e} />
          ))}
        </div>
      )}
    </Card>
  );
}
