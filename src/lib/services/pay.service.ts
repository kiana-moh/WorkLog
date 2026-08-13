import { centsToDollars, computePayCents } from "@/lib/money";
import {
  durationMinutes,
  splitRegularAndOvertimeMinutes,
  workDateFor,
} from "@/lib/time";
import { InvalidPayInputError, UserNotFoundError } from "./errors";
import type {
  ApprovalStatusValue,
  OvertimePeriodReader,
  PayrollUserDirectory,
  RoleValue,
  SessionRangeReader,
} from "./ports";

/**
 * Pay calculation — the one place a bug becomes a wrong paycheck. Every figure
 * is a PURE FUNCTION of already-tested primitives (money.ts / time.ts) and the
 * persisted data; this service invents no money or time arithmetic of its own.
 *
 * Invariants (enforced, not assumed):
 *  - Pay is based on CLOCKED time (WorkSession clockIn→clockOut), never task
 *    intervals (Steps 2 & 8). Tasks are the "why" shown on drill-down.
 *  - All money is INTEGER CENTS via computePayCents/centsToDollars. No floats
 *    touch a money value: the sole non-integer input, overtimeMultiplier, is
 *    quantized to an integer overtime rate (whole cents/hour) before any pay is
 *    computed, and every day's cents is rounded (round-half-up, in
 *    computePayCents) then summed as integers — the per-day breakdown reconciles
 *    exactly to the total, with no floating-point accumulation.
 *  - Day bucketing uses workDateFor(APP_TIMEZONE); the 8h overtime threshold is
 *    DAILY (via splitRegularAndOvertimeMinutes), not per-period.
 *  - Pay is computed on read, never stored.
 *
 * Overtime pay POLICY (stated, not buried): overtime is paid at the base rate
 * by default (overtimeMultiplier = 1.0, i.e. NO premium). Worklog does not
 * assume a statutory premium — local overtime rules (e.g. weekly-hours
 * thresholds and exemptions) vary by jurisdiction and Worklog can't infer them,
 * and an admin approves overtime explicitly. A premium is opt-in via
 * overtimeMultiplier; the effective overtime rate is surfaced in every result.
 *
 * Overtime APPROVAL treatment: overtime minutes are payable ONLY when the day's
 * OvertimeApproval status is APPROVED. PENDING, REJECTED, or no record → the
 * overtime is still surfaced (per-day breakdown + unapprovedOvertimeCents) but
 * EXCLUDED from the payable total until approved. Regular minutes (≤ 8h/day) are
 * always payable regardless of approval.
 *
 * OPEN sessions (no clockOut) are excluded from a finalized period total and
 * their count is surfaced (excludedOpenSessionCount) so an admin knows the
 * number omits work in progress.
 */

export type DayApprovalStatus = ApprovalStatusValue | "NONE";

export interface DayPay {
  workDate: string;
  regularMinutes: number;
  overtimeMinutes: number;
  approvalStatus: DayApprovalStatus;
  /** True only when approvalStatus === "APPROVED". */
  overtimePayable: boolean;
  regularCents: number;
  /** Pay for overtimeMinutes at the overtime rate (whether or not payable). */
  overtimeCents: number;
}

export interface ComputedPeriodPay {
  userId: string;
  rateSet: true;
  periodStart: string;
  periodEnd: string;
  rateCentsPerHour: number;
  overtimeMultiplier: number;
  overtimeRateCents: number;
  days: DayPay[];
  totalRegularMinutes: number;
  totalOvertimeMinutes: number;
  regularCents: number;
  payableOvertimeCents: number;
  /** Overtime that is not yet approved (PENDING/REJECTED/none) — not in the total. */
  unapprovedOvertimeCents: number;
  totalPayableCents: number;
  totalPayableDisplay: string;
  excludedOpenSessionCount: number;
}

export interface RateUnsetPeriodPay {
  userId: string;
  rateSet: false;
  periodStart: string;
  periodEnd: string;
  /** Hours are rate-independent, so they are reported even with no rate set —
   *  the admin can see the person worked before their rate is configured. */
  totalRegularMinutes: number;
  totalOvertimeMinutes: number;
  excludedOpenSessionCount: number;
}

export type UserPeriodPay = ComputedPeriodPay | RateUnsetPeriodPay;

/** Lighter per-user row for the whole-company monthly view. */
export type AllUsersPeriodPayRow =
  | { userId: string; userName: string | null; rateSet: false }
  | {
      userId: string;
      userName: string | null;
      rateSet: true;
      rateCentsPerHour: number;
      totalRegularMinutes: number;
      totalOvertimeMinutes: number;
      regularCents: number;
      payableOvertimeCents: number;
      unapprovedOvertimeCents: number;
      totalPayableCents: number;
      totalPayableDisplay: string;
      excludedOpenSessionCount: number;
    };

export interface AllUsersPeriodPay {
  periodStart: string;
  periodEnd: string;
  users: AllUsersPeriodPayRow[];
}

/** One active user paired with their FULL period pay (per-day breakdown kept).
 *  The lighter AllUsersPeriodPayRow discards `days`; the admin dashboard needs
 *  them (spend-per-day, drill-down) so it consumes this shape instead. */
export interface UserDetailedPeriodPay {
  user: { id: string; name: string | null; role?: RoleValue };
  pay: UserPeriodPay;
}

export interface AllUsersDetailedPeriodPay {
  periodStart: string;
  periodEnd: string;
  users: UserDetailedPeriodPay[];
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Generous UTC window guaranteed to contain every instant of [start, end]
 *  APP_TIMEZONE days (any offset); precise attribution is done via workDateFor. */
function utcWindowFor(periodStart: string, periodEnd: string): { start: Date; end: Date } {
  const startRef = new Date(`${periodStart}T00:00:00.000Z`).getTime();
  const endRef = new Date(`${periodEnd}T00:00:00.000Z`).getTime();
  return { start: new Date(startRef - DAY_MS), end: new Date(endRef + 2 * DAY_MS) };
}

function assertValidPeriod(periodStart: string, periodEnd: string): void {
  if (!DATE_RE.test(periodStart) || !DATE_RE.test(periodEnd)) {
    throw new InvalidPayInputError(
      `period dates must be YYYY-MM-DD (got ${periodStart}..${periodEnd})`,
    );
  }
  if (periodEnd < periodStart) {
    throw new InvalidPayInputError(
      `periodEnd (${periodEnd}) is before periodStart (${periodStart})`,
    );
  }
}

function assertValidMultiplier(overtimeMultiplier: number): void {
  if (!Number.isFinite(overtimeMultiplier) || overtimeMultiplier < 1) {
    throw new InvalidPayInputError(
      `overtimeMultiplier must be a finite number >= 1 (got ${overtimeMultiplier})`,
    );
  }
}

export interface PayServiceDeps {
  sessions: SessionRangeReader;
  overtime: OvertimePeriodReader;
  users: PayrollUserDirectory;
  /** Lazy APP_TIMEZONE getter — keeps env out of module load (build-safe). */
  getTimeZone: () => string;
  /** Lazy daily overtime threshold in minutes (default 480 / 8h). */
  getOvertimeThreshold: () => number;
}

export function createPayService({
  sessions,
  overtime,
  users,
  getTimeZone,
  getOvertimeThreshold,
}: PayServiceDeps) {
  /**
   * Pay for one user over [periodStart, periodEnd] at an explicit rate.
   * rateCentsPerHour === null → a typed "rate unset" result (never $0).
   */
  async function computeUserPeriodPay(
    userId: string,
    periodStart: string,
    periodEnd: string,
    rateCentsPerHour: number | null,
    overtimeMultiplier = 1.0,
  ): Promise<UserPeriodPay> {
    assertValidPeriod(periodStart, periodEnd);
    assertValidMultiplier(overtimeMultiplier);

    const timeZone = getTimeZone();
    const { start, end } = utcWindowFor(periodStart, periodEnd);
    const candidates = await sessions.findByUserWithClockInBetween(userId, start, end);

    // Attribute each session to its clockIn's workDate; keep only in-period rows.
    const inPeriod = candidates.filter((s) => {
      const d = workDateFor(s.clockIn, timeZone);
      return d >= periodStart && d <= periodEnd;
    });
    const excludedOpenSessionCount = inPeriod.filter((s) => s.clockOut === null).length;

    // Sum completed clocked minutes per workDate, then split each day into
    // regular/overtime. This is rate-INDEPENDENT — hours are a fact of the
    // clock, reported even when no rate is set.
    const minutesByDate = new Map<string, number>();
    for (const s of inPeriod) {
      if (s.clockOut === null) continue; // open session: excluded from finalized total
      const workDate = workDateFor(s.clockIn, timeZone);
      const minutes = durationMinutes(s.clockIn, s.clockOut);
      minutesByDate.set(workDate, (minutesByDate.get(workDate) ?? 0) + minutes);
    }
    const overtimeThreshold = getOvertimeThreshold();
    const daySplits = [...minutesByDate.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([workDate, dayMinutes]) => ({
        workDate,
        ...splitRegularAndOvertimeMinutes(dayMinutes, overtimeThreshold),
      }));
    let totalRegularMinutes = 0;
    let totalOvertimeMinutes = 0;
    for (const d of daySplits) {
      totalRegularMinutes += d.regular;
      totalOvertimeMinutes += d.overtime;
    }

    // Rate unset → a typed result that still reports hours, never $0 and never pay.
    if (rateCentsPerHour === null) {
      return {
        userId,
        rateSet: false,
        periodStart,
        periodEnd,
        totalRegularMinutes,
        totalOvertimeMinutes,
        excludedOpenSessionCount,
      };
    }

    const approvals = await overtime.listForUserInRange(userId, periodStart, periodEnd);
    const statusByDate = new Map<string, ApprovalStatusValue>(
      approvals.map((a) => [a.workDate, a.status]),
    );

    // The overtime multiplier is the only non-integer input; quantize it into an
    // integer overtime rate (whole cents/hour) once, up front. All pay below is
    // integer-only via computePayCents.
    const overtimeRateCents = Math.round(rateCentsPerHour * overtimeMultiplier);

    const days: DayPay[] = daySplits.map(({ workDate, regular, overtime: overtimeMinutes }) => {
      const approvalStatus: DayApprovalStatus = statusByDate.get(workDate) ?? "NONE";
      return {
        workDate,
        regularMinutes: regular,
        overtimeMinutes,
        approvalStatus,
        overtimePayable: approvalStatus === "APPROVED",
        regularCents: computePayCents(regular, rateCentsPerHour),
        overtimeCents: computePayCents(overtimeMinutes, overtimeRateCents),
      };
    });

    let regularCents = 0;
    let payableOvertimeCents = 0;
    let unapprovedOvertimeCents = 0;
    for (const d of days) {
      regularCents += d.regularCents;
      if (d.overtimePayable) payableOvertimeCents += d.overtimeCents;
      else unapprovedOvertimeCents += d.overtimeCents;
    }
    const totalPayableCents = regularCents + payableOvertimeCents;

    return {
      userId,
      rateSet: true,
      periodStart,
      periodEnd,
      rateCentsPerHour,
      overtimeMultiplier,
      overtimeRateCents,
      days,
      totalRegularMinutes,
      totalOvertimeMinutes,
      regularCents,
      payableOvertimeCents,
      unapprovedOvertimeCents,
      totalPayableCents,
      totalPayableDisplay: centsToDollars(totalPayableCents),
      excludedOpenSessionCount,
    };
  }

  return {
    computeUserPeriodPay,

    /** Route entry: resolve the user's persisted rate, then compute. */
    async computeUserPeriodPayForUser(
      userId: string,
      periodStart: string,
      periodEnd: string,
      overtimeMultiplier = 1.0,
    ): Promise<UserPeriodPay> {
      const user = await users.findWithRate(userId);
      if (!user) {
        throw new UserNotFoundError();
      }
      return computeUserPeriodPay(
        userId,
        periodStart,
        periodEnd,
        user.rateCents,
        overtimeMultiplier,
      );
    },

    /**
     * Whole-company payroll view: every ACTIVE user with their own persisted
     * rate. Users are isolated (each computed from their own userId's rows);
     * unset-rate users are flagged, never silently zeroed.
     *
     * The nightly/monthly payroll job can call this directly — it must not
     * assume a route is the only caller.
     */
    async computeAllUsersPeriodPay(
      periodStart: string,
      periodEnd: string,
      overtimeMultiplier = 1.0,
    ): Promise<AllUsersPeriodPay> {
      assertValidPeriod(periodStart, periodEnd);
      assertValidMultiplier(overtimeMultiplier);

      const activeUsers = await users.listActiveWithRates();
      const rows: AllUsersPeriodPayRow[] = [];
      for (const user of activeUsers) {
        const pay = await computeUserPeriodPay(
          user.id,
          periodStart,
          periodEnd,
          user.rateCents,
          overtimeMultiplier,
        );
        if (!pay.rateSet) {
          rows.push({ userId: user.id, userName: user.name, rateSet: false });
          continue;
        }
        rows.push({
          userId: user.id,
          userName: user.name,
          rateSet: true,
          rateCentsPerHour: pay.rateCentsPerHour,
          totalRegularMinutes: pay.totalRegularMinutes,
          totalOvertimeMinutes: pay.totalOvertimeMinutes,
          regularCents: pay.regularCents,
          payableOvertimeCents: pay.payableOvertimeCents,
          unapprovedOvertimeCents: pay.unapprovedOvertimeCents,
          totalPayableCents: pay.totalPayableCents,
          totalPayableDisplay: pay.totalPayableDisplay,
          excludedOpenSessionCount: pay.excludedOpenSessionCount,
        });
      }
      return { periodStart, periodEnd, users: rows };
    },

    /**
     * Like computeAllUsersPeriodPay, but returns each active user's FULL
     * UserPeriodPay (with the per-day breakdown), not the flattened summary
     * row. This is the single read the admin dashboard aggregates over: the
     * team table, company totals, spend-per-day and hours-per-employee are all
     * derived from these already-computed figures — no money arithmetic happens
     * downstream. Each user is still computed in isolation from their own rows.
     */
    async listActiveUsersPeriodPay(
      periodStart: string,
      periodEnd: string,
      overtimeMultiplier = 1.0,
    ): Promise<AllUsersDetailedPeriodPay> {
      assertValidPeriod(periodStart, periodEnd);
      assertValidMultiplier(overtimeMultiplier);

      const activeUsers = await users.listActiveWithRates();
      const rows: UserDetailedPeriodPay[] = [];
      for (const user of activeUsers) {
        const pay = await computeUserPeriodPay(
          user.id,
          periodStart,
          periodEnd,
          user.rateCents,
          overtimeMultiplier,
        );
        rows.push({ user: { id: user.id, name: user.name, role: user.role }, pay });
      }
      return { periodStart, periodEnd, users: rows };
    },
  };
}

export type PayService = ReturnType<typeof createPayService>;
