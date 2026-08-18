import { formatInTimeZone } from "date-fns-tz";
import { durationMinutes, workDateFor } from "@/lib/time";
import type {
  SessionLocation,
  TaskKindValue,
  WorkIntervalRecord,
  WorkSessionRecord,
} from "./ports";

/*
 * Read model for the employee "Today" surface. Framework-free; repositories
 * injected. Assembles server-authoritative, serializable state (labels already
 * formatted in APP_TIMEZONE; durations precomputed) so the page paints complete
 * with no client fetch. Reuses the tested time.ts primitives.
 *
 * "Logged" figures are the sum of COMPLETED interval durations (task work); the
 * currently-running interval is reported separately and its live time folds
 * into these totals when it is finished (via a refresh).
 */

interface TaskFields {
  kind: TaskKindValue;
  githubRepo: string | null;
  githubIssueNumber: number | null;
  githubIssueTitle: string | null;
  githubIssueUrl: string | null;
  description: string | null;
}

interface LoggedIntervalRow {
  id: string;
  startedAt: Date;
  endedAt: Date | null;
  endedAtIsManual: boolean;
  task: TaskFields;
}

export interface TaskView {
  kind: TaskKindValue;
  repo: string | null;
  issueNumber: number | null;
  issueTitle: string | null;
  issueUrl: string | null;
  description: string | null;
}

export interface LogEntry {
  id: string;
  startLabel: string;
  finishLabel: string;
  durationMinutes: number;
  endedAtIsManual: boolean;
  task: TaskView;
}

export interface TodayState {
  serverNowIso: string;
  timeZone: string;
  session: {
    id: string;
    clockInIso: string;
    startedLabel: string;
    location: SessionLocation;
  } | null;
  running: {
    intervalId: string;
    startedAtIso: string;
    task: TaskView;
  } | null;
  log: LogEntry[];
  loggedTodayMinutes: number;
  loggedWeekMinutes: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Monday (ISO week start) of the given YYYY-MM-DD, as a YYYY-MM-DD string. */
function mondayOf(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  const daysSinceMonday = (d.getUTCDay() + 6) % 7; // getUTCDay: 0=Sun..6=Sat
  return new Date(d.getTime() - daysSinceMonday * DAY_MS).toISOString().slice(0, 10);
}

/** Generous UTC window covering every instant of the tz days [startDate, endDate]. */
function utcWindow(startDate: string, endDate: string): { start: Date; end: Date } {
  const s = new Date(`${startDate}T00:00:00.000Z`).getTime();
  const e = new Date(`${endDate}T00:00:00.000Z`).getTime();
  return { start: new Date(s - DAY_MS), end: new Date(e + 2 * DAY_MS) };
}

function toTaskView(task: TaskFields): TaskView {
  return {
    kind: task.kind,
    repo: task.githubRepo,
    issueNumber: task.githubIssueNumber,
    issueTitle: task.githubIssueTitle,
    issueUrl: task.githubIssueUrl,
    description: task.description,
  };
}

export interface WeekEntries {
  sessions: { id: string; clockIn: Date; clockOut: Date | null }[];
  intervals: {
    id: string;
    startedAt: Date;
    endedAt: Date;
    endedAtIsManual: boolean;
    task: TaskView;
  }[];
  running: { id: string; startedAt: Date; task: TaskView } | null;
}

export interface TimesheetServiceDeps {
  sessions: {
    findOpenSession(userId: string): Promise<WorkSessionRecord | null>;
    findByUserWithClockInBetween(
      userId: string,
      start: Date,
      end: Date,
    ): Promise<WorkSessionRecord[]>;
  };
  intervals: {
    findRunningForUser(userId: string): Promise<WorkIntervalRecord | null>;
    findCompletedForUserBetween(
      userId: string,
      start: Date,
      end: Date,
    ): Promise<LoggedIntervalRow[]>;
  };
  tasks: { findById(id: string): Promise<TaskFields | null> };
  getTimeZone: () => string;
}

export function createTimesheetService({
  sessions,
  intervals,
  tasks,
  getTimeZone,
}: TimesheetServiceDeps) {
  return {
    async getTodayState(userId: string, now: Date = new Date()): Promise<TodayState> {
      const timeZone = getTimeZone();
      const today = workDateFor(now, timeZone);
      const weekStart = mondayOf(today);

      const [openSession, running] = await Promise.all([
        sessions.findOpenSession(userId),
        intervals.findRunningForUser(userId),
      ]);
      const runningTask = running ? await tasks.findById(running.taskId) : null;

      const window = utcWindow(weekStart, today);
      const weekRows = await intervals.findCompletedForUserBetween(
        userId,
        window.start,
        window.end,
      );

      // Attribute by the interval's startedAt workDate; keep only this week.
      const weekCompleted = weekRows.filter((row) => {
        const d = workDateFor(row.startedAt, timeZone);
        return d >= weekStart && d <= today && row.endedAt !== null;
      });
      const todayCompleted = weekCompleted.filter(
        (row) => workDateFor(row.startedAt, timeZone) === today,
      );

      const minutesOf = (row: LoggedIntervalRow) =>
        // endedAt is non-null here (filtered above); the interval CHECK
        // guarantees endedAt > startedAt.
        durationMinutes(row.startedAt, row.endedAt as Date);

      return {
        serverNowIso: now.toISOString(),
        timeZone,
        session: openSession
          ? {
              id: openSession.id,
              clockInIso: openSession.clockIn.toISOString(),
              startedLabel: formatInTimeZone(openSession.clockIn, timeZone, "HH:mm"),
              location: openSession.location,
            }
          : null,
        running:
          running && runningTask
            ? {
                intervalId: running.id,
                startedAtIso: running.startedAt.toISOString(),
                task: toTaskView(runningTask),
              }
            : null,
        log: todayCompleted.map((row) => ({
          id: row.id,
          startLabel: formatInTimeZone(row.startedAt, timeZone, "HH:mm"),
          finishLabel: formatInTimeZone(row.endedAt as Date, timeZone, "HH:mm"),
          durationMinutes: minutesOf(row),
          endedAtIsManual: row.endedAtIsManual,
          task: toTaskView(row.task),
        })),
        loggedTodayMinutes: todayCompleted.reduce((acc, r) => acc + minutesOf(r), 0),
        loggedWeekMinutes: weekCompleted.reduce((acc, r) => acc + minutesOf(r), 0),
      };
    },

    /**
     * Raw sessions + completed intervals (+ any running interval) whose start
     * falls in [start, end), for the employee's own week grid. Scoped to the
     * given userId only. The page maps these to pixel geometry.
     */
    async getWeekEntries(
      userId: string,
      start: Date,
      end: Date,
    ): Promise<WeekEntries> {
      const [sessionRows, intervalRows, running] = await Promise.all([
        sessions.findByUserWithClockInBetween(userId, start, end),
        intervals.findCompletedForUserBetween(userId, start, end),
        intervals.findRunningForUser(userId),
      ]);
      const runningTask = running ? await tasks.findById(running.taskId) : null;

      return {
        sessions: sessionRows.map((s) => ({
          id: s.id,
          clockIn: s.clockIn,
          clockOut: s.clockOut,
        })),
        intervals: intervalRows
          .filter((r) => r.endedAt !== null)
          .map((r) => ({
            id: r.id,
            startedAt: r.startedAt,
            endedAt: r.endedAt as Date,
            endedAtIsManual: r.endedAtIsManual,
            task: toTaskView(r.task),
          })),
        running:
          running &&
          runningTask &&
          running.startedAt.getTime() >= start.getTime() &&
          running.startedAt.getTime() < end.getTime()
            ? { id: running.id, startedAt: running.startedAt, task: toTaskView(runningTask) }
            : null,
      };
    },
  };
}

export type TimesheetService = ReturnType<typeof createTimesheetService>;
