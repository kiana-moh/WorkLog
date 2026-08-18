import { formatInTimeZone } from "date-fns-tz";
import { centsToDollars } from "@/lib/money";
import { durationMinutes, splitRegularAndOvertimeMinutes, workDateFor } from "@/lib/time";
import { UserNotFoundError } from "./errors";
import type { AllUsersDetailedPeriodPay, UserPeriodPay } from "./pay.service";
import type { OpenSessionRow, OvertimeApprovalRecord, SessionLocation } from "./ports";
import type { TaskView } from "./timesheet.service";

/**
 * Admin reporting/aggregation service. It answers the admin's question — "what
 * do I owe each person, and why" — by COMPOSING the already-tested pay, overtime
 * and timesheet reads and reshaping them for the dashboard. It performs no
 * money or time arithmetic of its own beyond integer bucketing and the
 * largest-remainder allocation below; every dollar it reports traces back to a
 * figure the pay service computed.
 *
 * Two things worth stating because they shape the numbers:
 *
 *  - SPEND is payable spend. It is computed only for users with a rate set;
 *    rate-unset users still appear (with hours) in the team table and the
 *    hours chart, but contribute $0 to spend until a rate exists.
 *
 *  - SPEND-PER-ISSUE attributes each person's payable pay for the period across
 *    the minutes they clocked, in proportion to time. A GitHub issue's cost is
 *    the share of pay for the minutes logged to it. Pay is based on CLOCKED
 *    session time, but not all clocked time is logged to a task; the remainder
 *    (free-text task time AND clocked time not logged to any issue) is gathered
 *    into a single "Untracked (free-text)" bucket so the bars always reconcile
 *    EXACTLY to total payable — nothing is hidden. Issues beyond the top ten are
 *    summed into "Other".
 */

// ---------------------------------------------------------------------------
// Injected dependencies (narrow function seams — fakes in tests)
// ---------------------------------------------------------------------------

/** A completed interval (company-wide) paired with its task and owner. */
export interface PeriodIntervalRow {
  id: string;
  userId: string;
  startedAt: Date;
  endedAt: Date;
  endedAtIsManual: boolean;
  task: TaskView;
}

export interface ReportServiceDeps {
  listActiveUsersPeriodPay: (
    periodStart: string,
    periodEnd: string,
  ) => Promise<AllUsersDetailedPeriodPay>;
  computeUserPeriodPayForUser: (
    userId: string,
    periodStart: string,
    periodEnd: string,
  ) => Promise<UserPeriodPay>;
  listPeriodIntervals: (start: Date, end: Date) => Promise<PeriodIntervalRow[]>;
  /** Sessions for one user in a UTC window — for the drill-down's per-day
   *  clock-in/out. Display only; pay still derives clocked minutes itself. */
  listUserSessions: (
    userId: string,
    start: Date,
    end: Date,
  ) => Promise<{ clockIn: Date; clockOut: Date | null }[]>;
  listOpenSessions: () => Promise<OpenSessionRow[]>;
  listPendingOvertime: () => Promise<OvertimeApprovalRecord[]>;
  listUserNames: () => Promise<{ id: string; name: string | null }[]>;
  getTimeZone: () => string;
  /** Daily overtime threshold in minutes (default 480 / 8h). */
  getOvertimeThreshold: () => number;
}

// ---------------------------------------------------------------------------
// Output view models
// ---------------------------------------------------------------------------

export interface TeamRow {
  userId: string;
  name: string;
  clockedIn: boolean;
  location: SessionLocation | null;
  /** HH:mm the open session started (APP_TIMEZONE); null when clocked out. */
  clockInLabel: string | null;
  periodMinutes: number;
  overtimeMinutes: number;
  rateSet: boolean;
  totalPayableCents: number | null;
  totalPayableDisplay: string | null;
  attentionCount: number;
}

export interface CompanyTotals {
  totalClockedMinutes: number;
  totalPayableCents: number;
  totalPayableDisplay: string;
  unsetRateCount: number;
  excludedOpenSessionCount: number;
}

export interface DaySpend {
  date: string;
  cents: number;
  display: string;
  minutes: number;
  people: number;
}

export interface IssueSpendBar {
  key: string;
  label: string;
  issueNumber: number | null;
  issueUrl: string | null;
  cents: number;
  display: string;
  /** "issue" | "other" | "untracked" — lets the view label the aggregates. */
  kind: "issue" | "other" | "untracked";
}

export interface SpendPerIssue {
  bars: IssueSpendBar[];
  totalCents: number;
  totalDisplay: string;
}

export interface EmployeeHours {
  userId: string;
  name: string;
  regularMinutes: number;
  overtimeMinutes: number;
  totalMinutes: number;
}

export interface TeamDashboard {
  periodStart: string;
  periodEnd: string;
  team: TeamRow[];
  totals: CompanyTotals;
  spendPerDay: DaySpend[];
  spendPerIssue: SpendPerIssue;
  hoursPerEmployee: EmployeeHours[];
}

export interface TaskReceipt {
  intervalId: string;
  kind: TaskView["kind"];
  label: string;
  issueNumber: number | null;
  issueUrl: string | null;
  repo: string | null;
  startLabel: string;
  finishLabel: string;
  durationMinutes: number;
  endedAtIsManual: boolean;
}

export interface DrilldownDay {
  workDate: string;
  /** First clock-in of the day (HH:mm, APP_TIMEZONE). "—" if unknown. */
  clockInLabel: string;
  /** Last clock-out of the day (HH:mm, APP_TIMEZONE). "—" if unknown. */
  clockOutLabel: string;
  /** How many sessions made up the day (>1 → the In/Out span covers all). */
  sessionCount: number;
  clockedMinutes: number;
  regularMinutes: number;
  overtimeMinutes: number;
  approvalStatus: string;
  overtimePayable: boolean;
  regularDisplay: string;
  overtimeDisplay: string;
  overtimeCents: number;
  dayTotalDisplay: string;
  over8h: boolean;
  tasks: TaskReceipt[];
}

export interface EmployeeDetail {
  userId: string;
  name: string;
  periodStart: string;
  periodEnd: string;
  rateSet: boolean;
  rateDisplay: string | null;
  totalPayableDisplay: string | null;
  totalClockedMinutes: number;
  totalOvertimeMinutes: number;
  /** Per-day pay breakdown; null when the rate is unset (no pay is computed). */
  days: DrilldownDay[] | null;
  /** Task receipts grouped by date — always available (the "why"). */
  receiptsByDate: { date: string; tasks: TaskReceipt[] }[];
}

export interface AttentionOvertimeItem {
  id: string;
  userName: string;
  workDate: string;
  totalMinutes: number;
  overtimeMinutes: number;
}

export interface AttentionEditedInterval {
  intervalId: string;
  userName: string;
  date: string;
  label: string;
  startLabel: string;
  finishLabel: string;
  durationMinutes: number;
}

export interface AttentionQueue {
  overtimeItems: AttentionOvertimeItem[];
  editedIntervals: AttentionEditedInterval[];
}

// ---------------------------------------------------------------------------
// Pure helpers (exported for unit tests)
// ---------------------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;
const UNTRACKED_LABEL = "Untracked (free-text)";
const ISSUE_LABEL_MAX = 42;

/** A generous UTC window covering every instant of the tz days [start, end]. */
function utcWindowFor(periodStart: string, periodEnd: string): { start: Date; end: Date } {
  const s = new Date(`${periodStart}T00:00:00.000Z`).getTime();
  const e = new Date(`${periodEnd}T00:00:00.000Z`).getTime();
  return { start: new Date(s - DAY_MS), end: new Date(e + 2 * DAY_MS) };
}

/** Every YYYY-MM-DD from start to end inclusive (calendar days, UTC stepping). */
export function eachDate(periodStart: string, periodEnd: string): string[] {
  const out: string[] = [];
  let t = new Date(`${periodStart}T00:00:00.000Z`).getTime();
  const end = new Date(`${periodEnd}T00:00:00.000Z`).getTime();
  while (t <= end) {
    out.push(new Date(t).toISOString().slice(0, 10));
    t += DAY_MS;
  }
  return out;
}

/** A person's name for display; a missing name is stated literally, never blank. */
function displayName(name: string | null): string {
  const trimmed = name?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : "Unnamed user";
}

function truncate(text: string, max = ISSUE_LABEL_MAX): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

function taskLabel(task: TaskView): string {
  if (task.kind === "GITHUB_ISSUE" && task.issueNumber !== null) {
    return `#${task.issueNumber} ${task.issueTitle ?? ""}`.trim();
  }
  return task.description?.trim() || "Free-text task";
}

/**
 * Distributes `totalCents` across `weights` in proportion, using the
 * largest-remainder method so the returned integers sum EXACTLY to totalCents —
 * no rounding drift, no cent invented or lost. Cents are aligned to the input
 * order. Zero total weight or zero cents → all zeros.
 */
export function allocateCentsByMinutes(totalCents: number, weights: number[]): number[] {
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  if (totalCents === 0 || totalWeight === 0) {
    return weights.map(() => 0);
  }
  const floors = weights.map((w) => Math.floor((totalCents * w) / totalWeight));
  const assigned = floors.reduce((acc, c) => acc + c, 0);
  const leftover = totalCents - assigned; // 0 .. weights.length - 1 whole cents
  // Rank by fractional remainder desc; ties go to the larger weight, then order.
  const ranked = weights
    .map((w, i) => ({ i, w, rem: (totalCents * w) / totalWeight - floors[i] }))
    .sort((a, b) => b.rem - a.rem || b.w - a.w || a.i - b.i);
  const result = floors.slice();
  for (let k = 0; k < leftover; k++) {
    result[ranked[k].i] += 1;
  }
  return result;
}

export function buildCompanyTotals(detailed: AllUsersDetailedPeriodPay): CompanyTotals {
  let totalClockedMinutes = 0;
  let totalPayableCents = 0;
  let unsetRateCount = 0;
  let excludedOpenSessionCount = 0;
  for (const { pay } of detailed.users) {
    totalClockedMinutes += pay.totalRegularMinutes + pay.totalOvertimeMinutes;
    excludedOpenSessionCount += pay.excludedOpenSessionCount;
    if (pay.rateSet) totalPayableCents += pay.totalPayableCents;
    else unsetRateCount += 1;
  }
  return {
    totalClockedMinutes,
    totalPayableCents,
    totalPayableDisplay: centsToDollars(totalPayableCents),
    unsetRateCount,
    excludedOpenSessionCount,
  };
}

export function buildTeamRows(
  detailed: AllUsersDetailedPeriodPay,
  openByUser: Map<string, OpenSessionRow>,
  pendingCountByUser: Map<string, number>,
  timeZone: string,
): TeamRow[] {
  return detailed.users.map(({ user, pay }) => {
    const open = openByUser.get(user.id);
    return {
      userId: user.id,
      name: displayName(user.name),
      clockedIn: open !== undefined,
      location: open?.location ?? null,
      clockInLabel: open ? formatInTimeZone(open.clockIn, timeZone, "HH:mm") : null,
      periodMinutes: pay.totalRegularMinutes + pay.totalOvertimeMinutes,
      overtimeMinutes: pay.totalOvertimeMinutes,
      rateSet: pay.rateSet,
      totalPayableCents: pay.rateSet ? pay.totalPayableCents : null,
      totalPayableDisplay: pay.rateSet ? pay.totalPayableDisplay : null,
      attentionCount: pendingCountByUser.get(user.id) ?? 0,
    };
  });
}

export function buildSpendPerDay(
  detailed: AllUsersDetailedPeriodPay,
  periodStart: string,
  periodEnd: string,
): DaySpend[] {
  const slots = new Map<string, { cents: number; minutes: number; people: Set<string> }>();
  for (const date of eachDate(periodStart, periodEnd)) {
    slots.set(date, { cents: 0, minutes: 0, people: new Set() });
  }
  for (const { user, pay } of detailed.users) {
    if (!pay.rateSet) continue; // no rate → no payable spend to place on a day
    for (const day of pay.days) {
      const slot = slots.get(day.workDate);
      if (!slot) continue;
      slot.cents += day.regularCents + (day.overtimePayable ? day.overtimeCents : 0);
      slot.minutes += day.regularMinutes + day.overtimeMinutes;
      slot.people.add(user.id);
    }
  }
  return [...slots.entries()].map(([date, s]) => ({
    date,
    cents: s.cents,
    display: centsToDollars(s.cents),
    minutes: s.minutes,
    people: s.people.size,
  }));
}

export function buildHoursPerEmployee(detailed: AllUsersDetailedPeriodPay): EmployeeHours[] {
  return detailed.users
    .map(({ user, pay }) => ({
      userId: user.id,
      name: displayName(user.name),
      regularMinutes: pay.totalRegularMinutes,
      overtimeMinutes: pay.totalOvertimeMinutes,
      totalMinutes: pay.totalRegularMinutes + pay.totalOvertimeMinutes,
    }))
    .filter((row) => row.totalMinutes > 0)
    .sort((a, b) => b.totalMinutes - a.totalMinutes || a.name.localeCompare(b.name));
}

interface IssueAgg {
  label: string;
  issueNumber: number | null;
  issueUrl: string | null;
  cents: number;
}

/**
 * Attributes payable pay to GitHub issues (see the file header for the policy).
 * Reconciles EXACTLY to Σ payable: for each user, payable cents are allocated
 * across {issues…, untracked} by clocked-minute share via largest remainder,
 * where untracked absorbs free-text task time plus clocked time not logged to a
 * task. Top ten issues by cost are individual bars; the rest fold into "Other".
 */
export function buildSpendPerIssue(
  detailed: AllUsersDetailedPeriodPay,
  intervals: PeriodIntervalRow[],
): SpendPerIssue {
  const byUser = new Map<string, PeriodIntervalRow[]>();
  for (const iv of intervals) {
    const list = byUser.get(iv.userId);
    if (list) list.push(iv);
    else byUser.set(iv.userId, [iv]);
  }

  const issueAgg = new Map<string, IssueAgg>();
  let untrackedCents = 0;

  for (const { user, pay } of detailed.users) {
    if (!pay.rateSet || pay.totalPayableCents === 0) continue;
    const clocked = pay.totalRegularMinutes + pay.totalOvertimeMinutes;

    const issueMinutes = new Map<
      string,
      { minutes: number; issueNumber: number; issueUrl: string | null; title: string | null }
    >();
    let freeTextMinutes = 0;
    let loggedMinutes = 0;

    for (const iv of byUser.get(user.id) ?? []) {
      const minutes = durationMinutes(iv.startedAt, iv.endedAt);
      loggedMinutes += minutes;
      if (iv.task.kind === "GITHUB_ISSUE" && iv.task.issueNumber !== null) {
        const key = `${iv.task.repo ?? ""}#${iv.task.issueNumber}`;
        const cur = issueMinutes.get(key);
        if (cur) cur.minutes += minutes;
        else
          issueMinutes.set(key, {
            minutes,
            issueNumber: iv.task.issueNumber,
            issueUrl: iv.task.issueUrl,
            title: iv.task.issueTitle,
          });
      } else {
        freeTextMinutes += minutes;
      }
    }

    // Clocked time not logged to any task shares the "untracked" bucket with
    // free-text task time. max(clocked, logged) keeps the residual non-negative
    // even if intervals from an open (unpaid) session exceed finalized clocked
    // minutes — the allocation then simply spreads over the logged minutes.
    const unlogged = Math.max(0, clocked - loggedMinutes);

    const keys = [...issueMinutes.keys()];
    const weights = [
      ...keys.map((k) => issueMinutes.get(k)!.minutes),
      freeTextMinutes + unlogged,
    ];
    const cents = allocateCentsByMinutes(pay.totalPayableCents, weights);

    keys.forEach((key, idx) => {
      const meta = issueMinutes.get(key)!;
      const agg =
        issueAgg.get(key) ??
        {
          label: `#${meta.issueNumber} ${meta.title ?? ""}`.trim(),
          issueNumber: meta.issueNumber,
          issueUrl: meta.issueUrl,
          cents: 0,
        };
      agg.cents += cents[idx];
      issueAgg.set(key, agg);
    });
    untrackedCents += cents[cents.length - 1];
  }

  const sortedIssues = [...issueAgg.values()]
    .filter((i) => i.cents > 0)
    .sort((a, b) => b.cents - a.cents || (a.issueNumber ?? 0) - (b.issueNumber ?? 0));
  const top = sortedIssues.slice(0, 10);
  const rest = sortedIssues.slice(10);
  const otherCents = rest.reduce((acc, i) => acc + i.cents, 0);

  const bars: IssueSpendBar[] = top.map((i) => ({
    key: `issue:${i.issueNumber}`,
    label: truncate(i.label),
    issueNumber: i.issueNumber,
    issueUrl: i.issueUrl,
    cents: i.cents,
    display: centsToDollars(i.cents),
    kind: "issue",
  }));
  if (rest.length > 0) {
    bars.push({
      key: "other",
      label: `Other (${rest.length} ${rest.length === 1 ? "issue" : "issues"})`,
      issueNumber: null,
      issueUrl: null,
      cents: otherCents,
      display: centsToDollars(otherCents),
      kind: "other",
    });
  }
  if (untrackedCents > 0) {
    bars.push({
      key: "untracked",
      label: UNTRACKED_LABEL,
      issueNumber: null,
      issueUrl: null,
      cents: untrackedCents,
      display: centsToDollars(untrackedCents),
      kind: "untracked",
    });
  }

  const totalCents = bars.reduce((acc, b) => acc + b.cents, 0);
  return { bars, totalCents, totalDisplay: centsToDollars(totalCents) };
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

export function createReportService(deps: ReportServiceDeps) {
  const {
    listActiveUsersPeriodPay,
    computeUserPeriodPayForUser,
    listPeriodIntervals,
    listUserSessions,
    listOpenSessions,
    listPendingOvertime,
    listUserNames,
    getTimeZone,
    getOvertimeThreshold,
  } = deps;

  function toReceipt(iv: PeriodIntervalRow, timeZone: string): TaskReceipt {
    return {
      intervalId: iv.id,
      kind: iv.task.kind,
      label: taskLabel(iv.task),
      issueNumber: iv.task.issueNumber,
      issueUrl: iv.task.issueUrl,
      repo: iv.task.repo,
      startLabel: formatInTimeZone(iv.startedAt, timeZone, "HH:mm"),
      finishLabel: formatInTimeZone(iv.endedAt, timeZone, "HH:mm"),
      durationMinutes: durationMinutes(iv.startedAt, iv.endedAt),
      endedAtIsManual: iv.endedAtIsManual,
    };
  }

  return {
    /** The team-overview landing: table rows, company totals, and the three
     *  chart datasets — all derived from one detailed pay read plus the
     *  company-wide intervals, open sessions and pending-overtime reads. */
    async getTeamDashboard(periodStart: string, periodEnd: string): Promise<TeamDashboard> {
      const timeZone = getTimeZone();
      const window = utcWindowFor(periodStart, periodEnd);
      const [detailed, openSessions, pending, rawIntervals] = await Promise.all([
        listActiveUsersPeriodPay(periodStart, periodEnd),
        listOpenSessions(),
        listPendingOvertime(),
        listPeriodIntervals(window.start, window.end),
      ]);

      // The dashboard reports on employees. An admin is active but is not a
      // payroll subject (an admin views their own team here), so admins are dropped
      // from the team, the company totals and every chart. Users with no role
      // (test fakes) are kept.
      const scoped = {
        ...detailed,
        users: detailed.users.filter((u) => u.user.role !== "ADMIN"),
      };

      const openByUser = new Map(openSessions.map((o) => [o.userId, o]));
      const pendingCountByUser = new Map<string, number>();
      for (const p of pending) {
        pendingCountByUser.set(p.userId, (pendingCountByUser.get(p.userId) ?? 0) + 1);
      }
      const periodIntervals = rawIntervals.filter((iv) => {
        const d = workDateFor(iv.startedAt, timeZone);
        return d >= periodStart && d <= periodEnd;
      });

      return {
        periodStart,
        periodEnd,
        team: buildTeamRows(scoped, openByUser, pendingCountByUser, timeZone),
        totals: buildCompanyTotals(scoped),
        spendPerDay: buildSpendPerDay(scoped, periodStart, periodEnd),
        spendPerIssue: buildSpendPerIssue(scoped, periodIntervals),
        hoursPerEmployee: buildHoursPerEmployee(scoped),
      };
    },

    /** The per-employee drill-down: pay breakdown by day (when a rate is set)
     *  and the task receipts grouped by date. Throws UserNotFoundError (→ the
     *  page renders not-found) if the user does not exist. */
    async getEmployeeDetail(
      userId: string,
      periodStart: string,
      periodEnd: string,
    ): Promise<EmployeeDetail> {
      const timeZone = getTimeZone();
      const window = utcWindowFor(periodStart, periodEnd);
      const [pay, rawIntervals, sessions, names] = await Promise.all([
        computeUserPeriodPayForUser(userId, periodStart, periodEnd),
        listPeriodIntervals(window.start, window.end),
        listUserSessions(userId, window.start, window.end),
        listUserNames(),
      ]);

      const name = names.find((n) => n.id === userId);
      if (!name) {
        throw new UserNotFoundError();
      }

      // First clock-in / last clock-out per day (completed sessions only, since
      // pay days are built from completed sessions). Keyed by the clock-in's
      // workDate so it lines up with the pay breakdown's day rows.
      const spanByDate = new Map<string, { firstIn: Date; lastOut: Date; count: number }>();
      for (const s of sessions) {
        if (s.clockOut === null) continue;
        const d = workDateFor(s.clockIn, timeZone);
        if (d < periodStart || d > periodEnd) continue;
        const cur = spanByDate.get(d);
        if (!cur) {
          spanByDate.set(d, { firstIn: s.clockIn, lastOut: s.clockOut, count: 1 });
        } else {
          if (s.clockIn < cur.firstIn) cur.firstIn = s.clockIn;
          if (s.clockOut > cur.lastOut) cur.lastOut = s.clockOut;
          cur.count += 1;
        }
      }

      const mine = rawIntervals.filter((iv) => {
        if (iv.userId !== userId) return false;
        const d = workDateFor(iv.startedAt, timeZone);
        return d >= periodStart && d <= periodEnd;
      });

      const receiptsMap = new Map<string, TaskReceipt[]>();
      for (const iv of mine) {
        const date = workDateFor(iv.startedAt, timeZone);
        const list = receiptsMap.get(date) ?? [];
        list.push(toReceipt(iv, timeZone));
        receiptsMap.set(date, list);
      }
      const receiptsByDate = [...receiptsMap.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, tasks]) => ({
          date,
          tasks: tasks.sort((x, y) => x.startLabel.localeCompare(y.startLabel)),
        }));

      const days: DrilldownDay[] | null = pay.rateSet
        ? pay.days.map((d) => {
            const clockedMinutes = d.regularMinutes + d.overtimeMinutes;
            const dayTotalCents = d.regularCents + (d.overtimePayable ? d.overtimeCents : 0);
            const span = spanByDate.get(d.workDate);
            return {
              workDate: d.workDate,
              clockInLabel: span ? formatInTimeZone(span.firstIn, timeZone, "HH:mm") : "—",
              clockOutLabel: span ? formatInTimeZone(span.lastOut, timeZone, "HH:mm") : "—",
              sessionCount: span?.count ?? 0,
              clockedMinutes,
              regularMinutes: d.regularMinutes,
              overtimeMinutes: d.overtimeMinutes,
              approvalStatus: d.approvalStatus,
              overtimePayable: d.overtimePayable,
              regularDisplay: centsToDollars(d.regularCents),
              overtimeDisplay: centsToDollars(d.overtimeCents),
              overtimeCents: d.overtimeCents,
              dayTotalDisplay: centsToDollars(dayTotalCents),
              over8h: clockedMinutes > getOvertimeThreshold(),
              tasks: (receiptsMap.get(d.workDate) ?? []).sort((x, y) =>
                x.startLabel.localeCompare(y.startLabel),
              ),
            };
          })
        : null;

      return {
        userId,
        name: displayName(name.name),
        periodStart,
        periodEnd,
        rateSet: pay.rateSet,
        rateDisplay: pay.rateSet ? `${centsToDollars(pay.rateCentsPerHour)}/hr` : null,
        totalPayableDisplay: pay.rateSet ? pay.totalPayableDisplay : null,
        totalClockedMinutes: pay.totalRegularMinutes + pay.totalOvertimeMinutes,
        totalOvertimeMinutes: pay.totalOvertimeMinutes,
        days,
        receiptsByDate,
      };
    },

    /** The attention queue: all PENDING overtime (unscoped, matching the badge)
     *  plus — informational — intervals with manually edited finish times in
     *  the period. */
    async getAttentionQueue(periodStart: string, periodEnd: string): Promise<AttentionQueue> {
      const timeZone = getTimeZone();
      const window = utcWindowFor(periodStart, periodEnd);
      const [pending, names, rawIntervals] = await Promise.all([
        listPendingOvertime(),
        listUserNames(),
        listPeriodIntervals(window.start, window.end),
      ]);
      const nameById = new Map(names.map((n) => [n.id, n.name]));

      const overtimeItems: AttentionOvertimeItem[] = pending.map((p) => ({
        id: p.id,
        userName: displayName(nameById.get(p.userId) ?? null),
        workDate: p.workDate,
        totalMinutes: p.totalMinutes,
        overtimeMinutes: splitRegularAndOvertimeMinutes(p.totalMinutes, getOvertimeThreshold())
          .overtime,
      }));

      const editedIntervals: AttentionEditedInterval[] = rawIntervals
        .filter((iv) => {
          if (!iv.endedAtIsManual) return false;
          const d = workDateFor(iv.startedAt, timeZone);
          return d >= periodStart && d <= periodEnd;
        })
        .map((iv) => ({
          intervalId: iv.id,
          userName: displayName(nameById.get(iv.userId) ?? null),
          date: workDateFor(iv.startedAt, timeZone),
          label: taskLabel(iv.task),
          startLabel: formatInTimeZone(iv.startedAt, timeZone, "HH:mm"),
          finishLabel: formatInTimeZone(iv.endedAt, timeZone, "HH:mm"),
          durationMinutes: durationMinutes(iv.startedAt, iv.endedAt),
        }));

      return { overtimeItems, editedIntervals };
    },
  };
}

export type ReportService = ReturnType<typeof createReportService>;
