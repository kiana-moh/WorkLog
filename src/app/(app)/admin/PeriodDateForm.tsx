"use client";
// Client: the explicit start/end date inputs navigate to the encoded period on
// submit (a form → URL change). The rest of the period bar is server-rendered
// links; only this small control needs interactivity.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { periodHref, type Period } from "./period";

export function PeriodDateForm({ basePath, period }: { basePath: string; period: Period }) {
  const router = useRouter();
  const [start, setStart] = useState(period.start);
  const [end, setEnd] = useState(period.end);

  const valid = /^\d{4}-\d{2}-\d{2}$/.test(start) && /^\d{4}-\d{2}-\d{2}$/.test(end) && end >= start;

  const INPUT =
    "h-control rounded border border-default bg-surface px-2 text-body text-primary [color-scheme:dark] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) router.push(periodHref(basePath, { start, end }));
      }}
    >
      <label className="flex items-center gap-1.5 text-caption text-tertiary">
        From
        <input
          type="date"
          value={start}
          onChange={(e) => setStart(e.target.value)}
          aria-label="Period start date"
          className={INPUT}
        />
      </label>
      <label className="flex items-center gap-1.5 text-caption text-tertiary">
        To
        <input
          type="date"
          value={end}
          onChange={(e) => setEnd(e.target.value)}
          aria-label="Period end date"
          className={INPUT}
        />
      </label>
      <Button type="submit" size="small" variant="secondary" disabled={!valid}>
        Apply range
      </Button>
    </form>
  );
}
