import { formatMinutes } from "./format";

/*
 * Day and week logged-duration totals. Server component — plain figures with
 * tabular numerals. No pay, rate, or currency: employee surfaces never expose
 * money. Figures are completed logged time; the running task's live time folds
 * in when it is finished.
 */
export function Totals({
  loggedTodayMinutes,
  loggedWeekMinutes,
}: {
  loggedTodayMinutes: number;
  loggedWeekMinutes: number;
}) {
  return (
    <div className="grid grid-cols-2 gap-4">
      <TotalCard label="Logged today" minutes={loggedTodayMinutes} />
      <TotalCard label="Logged this week" minutes={loggedWeekMinutes} />
    </div>
  );
}

function TotalCard({ label, minutes }: { label: string; minutes: number }) {
  return (
    <div className="rounded-card border border-subtle bg-surface p-4">
      <div className="text-caption text-tertiary">{label}</div>
      <div className="mt-1 text-title font-semibold tabular-nums text-primary">
        {formatMinutes(minutes)}
      </div>
    </div>
  );
}
