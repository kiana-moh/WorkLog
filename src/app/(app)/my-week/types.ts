import type { TaskView } from "@/lib/services/timesheet.service";

/*
 * Serializable view models for the week grid. Pixel positions and labels are
 * computed server-side (in page.tsx) via the geometry layer; the client grid
 * only renders and handles interaction.
 */

/** A session shown in a day's header, with its clock-in/out and edit target. */
export interface SessionVM {
  id: string;
  inLabel: string; // "09:00"
  outLabel: string | null; // "17:00", or null while still open
  clockInIso: string;
  clockOutIso: string | null;
  /** Closed sessions can be edited; an open (in-progress) one cannot. */
  editable: boolean;
}

export interface ColumnVM {
  dayIndex: number;
  dayName: string; // "Mon"
  dateLabel: string; // "Jun 1"
  date: string; // "2026-06-01"
  clockedMinutes: number;
  over8h: boolean;
  isToday: boolean;
  dayStartIso: string;
  /** The day's sessions (attributed by clock-in), for the In–Out display/edit. */
  sessions: SessionVM[];
}

export interface BandVM {
  dayIndex: number;
  topPx: number;
  heightPx: number;
  sessionId: string;
  clockInIso: string;
  clockOutIso: string | null; // null = still open (not editable)
  /** Closed sessions can have their clock-in/out edited (open ones cannot). */
  editable: boolean;
}

export interface BlockVM {
  key: string;
  id: string;
  dayIndex: number;
  topPx: number;
  heightPx: number;
  task: TaskView;
  startLabel: string; // "09:14"
  finishLabel: string; // "11:32" (or "In progress")
  durationMinutes: number;
  endedAtIsManual: boolean;
  running: boolean;
  startedAtIso: string;
  endedAtIso: string; // completed: the finish; running: server "now"
  /** Only completed, single-day intervals can have their start/finish edited. */
  editable: boolean;
}

export interface WeekVM {
  weekLabel: string; // "Jun 1 – Jun 7, 2026"
  timeZone: string;
  weekClockedMinutes: number;
  prevWeek: string; // "2026-05-25"
  nextWeek: string; // "2026-06-08"
  pxPerHour: number;
  gridHours: number;
  earliestTopPx: number | null;
  columns: ColumnVM[];
  bands: BandVM[];
  blocks: BlockVM[];
  nowTopPx: number | null;
  todayDayIndex: number | null;
}
