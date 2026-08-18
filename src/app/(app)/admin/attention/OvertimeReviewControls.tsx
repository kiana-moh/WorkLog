"use client";
// Client: a mutation handler. Posts the decision to the existing review
// endpoint, then reconciles to the server by refreshing (the decided item
// leaves the queue). The service refuses to re-review, so a 409 also means the
// item is already gone — we refresh rather than argue. Copy is literal.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

export function OvertimeReviewControls({ id }: { id: string }) {
  const router = useRouter();
  const { show } = useToast();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function review(decision: "APPROVED" | "REJECTED") {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/overtime/${id}/review`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ decision, note: note.trim() || undefined }),
      });
      if (res.ok) {
        show(decision === "APPROVED" ? "Overtime approved." : "Overtime rejected.", "success");
        router.refresh();
        return;
      }
      let message = "The review could not be saved.";
      try {
        const body = await res.json();
        message = body?.error?.message ?? message;
      } catch {
        /* keep the default message */
      }
      show(message, "critical");
      // Already decided elsewhere → it has left the queue; reconcile.
      if (res.status === 409) router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={1000}
        placeholder="Note (optional)"
        aria-label="Review note"
        className="h-control min-w-[180px] flex-1 rounded border border-default bg-surface px-2 text-body text-primary placeholder:text-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      />
      <Button size="small" variant="secondary" onClick={() => review("APPROVED")} loading={busy}>
        Approve
      </Button>
      <Button size="small" variant="secondary" onClick={() => review("REJECTED")} loading={busy}>
        Reject
      </Button>
    </div>
  );
}
