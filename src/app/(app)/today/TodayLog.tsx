import { EmptyState } from "@/components/ui/EmptyState";
import { StatusIndicator } from "@/components/ui/StatusIndicator";
import {
  Table,
  TableBody,
  TableCell,
  TableEmptyRow,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/Table";
import type { LogEntry } from "@/lib/services/timesheet.service";
import { formatMinutes } from "./format";
import { TaskLabel } from "./TaskLabel";

/*
 * Today's completed intervals. Server component. A manually edited finish time
 * is marked with the warning-token StatusIndicator "Finish time edited".
 */
export function TodayLog({ log }: { log: LogEntry[] }) {
  return (
    <section>
      <h2 className="mb-2 text-subheading font-semibold text-primary">Today&apos;s log</h2>
      <Table>
        <TableHead>
          <TableRow>
            <TableHeaderCell>Start</TableHeaderCell>
            <TableHeaderCell>Finish</TableHeaderCell>
            <TableHeaderCell numeric>Duration</TableHeaderCell>
            <TableHeaderCell>Task</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {log.length === 0 ? (
            <TableEmptyRow colSpan={4}>
              <EmptyState description="No work logged today." />
            </TableEmptyRow>
          ) : (
            log.map((entry) => (
              <TableRow key={entry.id}>
                <TableCell>
                  <span className="tabular-nums">{entry.startLabel}</span>
                </TableCell>
                <TableCell>
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <span className="tabular-nums">{entry.finishLabel}</span>
                    {entry.endedAtIsManual && (
                      <StatusIndicator status="warning" label="Finish time edited" />
                    )}
                  </span>
                </TableCell>
                <TableCell numeric>{formatMinutes(entry.durationMinutes)}</TableCell>
                <TableCell>
                  <TaskLabel task={entry.task} />
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </section>
  );
}
