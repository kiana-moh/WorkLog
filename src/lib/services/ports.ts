/**
 * Service-facing repository interfaces ("ports") and the record shapes they
 * traffic in. Services depend only on these; the Prisma-backed repositories
 * implement them structurally. Everything here is types — framework-free.
 *
 * Record shapes are the subset of columns the services reason about; real
 * Prisma rows carry extra fields (timestamps) and satisfy them structurally.
 */

export type SessionLocation = "HOME" | "OFFICE";
export type TaskKindValue = "GITHUB_ISSUE" | "FREE_TEXT";
export type TaskStatusValue = "ACTIVE" | "COMPLETED" | "ARCHIVED";
export type AuditActionValue = "CREATE" | "UPDATE" | "DELETE" | "OVERRIDE";
export type RoleValue = "ADMIN" | "EMPLOYEE";
export type ApprovalStatusValue = "PENDING" | "APPROVED" | "REJECTED";

export interface WorkSessionRecord {
  id: string;
  userId: string;
  clockIn: Date;
  clockOut: Date | null;
  location: SessionLocation;
}

export interface TaskRecord {
  id: string;
  userId: string;
  kind: TaskKindValue;
  githubRepo: string | null;
  githubIssueNumber: number | null;
  githubIssueTitle: string | null;
  githubIssueUrl: string | null;
  description: string | null;
  status: TaskStatusValue;
}

export interface WorkIntervalRecord {
  id: string;
  userId: string;
  taskId: string;
  workSessionId: string;
  startedAt: Date;
  endedAt: Date | null;
  endedAtIsManual: boolean;
}

export interface NewTask {
  userId: string;
  kind: TaskKindValue;
  description?: string;
  githubRepo?: string;
  githubIssueNumber?: number;
  githubIssueTitle?: string;
  githubIssueUrl?: string;
}

export interface NewInterval {
  userId: string;
  taskId: string;
  workSessionId: string;
  startedAt: Date;
}

export interface AuditEntry {
  entityType: string;
  entityId: string;
  action: AuditActionValue;
  actorId: string;
  /** Before/after snapshot; serialized to JSON by the repository. */
  changes: unknown;
}

// ---------------------------------------------------------------------------
// Repository ports (soft-deleted rows are invisible through these interfaces;
// that filtering is a data-access convention, not a business rule)
// ---------------------------------------------------------------------------

export interface SessionRepository {
  findOpenSession(userId: string): Promise<WorkSessionRecord | null>;
  createSession(
    userId: string,
    clockIn: Date,
    location: SessionLocation,
  ): Promise<WorkSessionRecord>;
  closeSession(sessionId: string, clockOut: Date): Promise<WorkSessionRecord>;
  getSessionById(sessionId: string): Promise<WorkSessionRecord | null>;
  /** Corrects a closed session's clock-in/clock-out (admin/self edit). */
  updateTimes(
    sessionId: string,
    clockIn: Date,
    clockOut: Date,
  ): Promise<WorkSessionRecord>;
  /**
   * The user's OTHER non-deleted sessions that could overlap [windowStart,
   * windowEnd] (excluding `excludeId`). Boundary-inclusive prefilter; the
   * service applies the precise overlap rule. An open session (clockOut null)
   * is open-ended and always a candidate if it starts before windowEnd.
   */
  findOverlapCandidatesForUser(
    userId: string,
    excludeId: string,
    windowStart: Date,
    windowEnd: Date,
  ): Promise<WorkSessionRecord[]>;
}

export interface TaskRepository {
  create(data: NewTask): Promise<TaskRecord>;
  findById(id: string): Promise<TaskRecord | null>;
  findByUser(
    userId: string,
    filter?: { status?: TaskStatusValue },
  ): Promise<TaskRecord[]>;
  softDelete(id: string, at: Date): Promise<void>;
}

export interface IntervalRepository {
  findRunningForUser(userId: string): Promise<WorkIntervalRecord | null>;
  create(data: NewInterval): Promise<WorkIntervalRecord>;
  endInterval(
    id: string,
    endedAt: Date,
    isManual: boolean,
  ): Promise<WorkIntervalRecord>;
  /** Corrects both endpoints of a closed interval (isManual flags the edit). */
  updateTimes(
    id: string,
    startedAt: Date,
    endedAt: Date,
    isManual: boolean,
  ): Promise<WorkIntervalRecord>;
  findById(id: string): Promise<WorkIntervalRecord | null>;
  /** The session's non-deleted intervals, for the "window still contains them"
   *  check when editing a session's clock-in/out. */
  findBySession(sessionId: string): Promise<WorkIntervalRecord[]>;
  softDelete(id: string, at: Date): Promise<void>;
  /** Ends all running intervals for the user; returns how many were closed. */
  closeRunningIntervalsForUser(userId: string, endedAt: Date): Promise<number>;
  /**
   * The user's other non-deleted intervals that could overlap [windowStart,
   * windowEnd] (excluding `excludeId`). The service applies the precise overlap
   * rule to the result — this is a coarse, boundary-inclusive prefilter.
   */
  findOverlapCandidates(
    userId: string,
    excludeId: string,
    windowStart: Date,
    windowEnd: Date,
  ): Promise<WorkIntervalRecord[]>;
}

export interface AuditLogRepository {
  /** Append-only by design: there is deliberately no update or delete. */
  append(entry: AuditEntry): Promise<void>;
}

// ---------------------------------------------------------------------------
// Users (auth context + admin active-flag management)
// ---------------------------------------------------------------------------

export interface UserRecord {
  id: string;
  role: RoleValue;
  active: boolean;
  name: string | null;
  email: string | null;
}

export interface UserRepository {
  findById(id: string): Promise<UserRecord | null>;
  setActive(id: string, active: boolean): Promise<UserRecord>;
  /** Sets (or clears, with null) the admin-only hourly rate in integer cents.
   *  The DB CHECK `User_rateCents_nonnegative` backstops negative values. */
  setRate(id: string, rateCents: number | null): Promise<PayrollUser>;
}

/** Narrow read for evaluating overtime across the whole company. */
export interface UserDirectory {
  listAllIds(): Promise<string[]>;
}

// ---------------------------------------------------------------------------
// Overtime approvals
// ---------------------------------------------------------------------------

export interface OvertimeApprovalRecord {
  id: string;
  userId: string;
  /** Calendar day in APP_TIMEZONE, "YYYY-MM-DD" (repo maps to/from @db.Date). */
  workDate: string;
  totalMinutes: number;
  status: ApprovalStatusValue;
  reviewedById: string | null;
  reviewedAt: Date | null;
  note: string | null;
}

export interface NewOvertimeApproval {
  userId: string;
  workDate: string;
  totalMinutes: number;
}

export interface OvertimeReview {
  status: "APPROVED" | "REJECTED";
  reviewedById: string;
  reviewedAt: Date;
  note?: string;
}

export interface OvertimeRepository {
  findByUserAndDate(userId: string, workDate: string): Promise<OvertimeApprovalRecord | null>;
  create(data: NewOvertimeApproval): Promise<OvertimeApprovalRecord>;
  updateTotalMinutes(id: string, totalMinutes: number): Promise<OvertimeApprovalRecord>;
  findById(id: string): Promise<OvertimeApprovalRecord | null>;
  review(id: string, review: OvertimeReview): Promise<OvertimeApprovalRecord>;
  listPending(): Promise<OvertimeApprovalRecord[]>;
}

/** Narrow read the overtime service needs over WorkSession rows. */
export interface SessionRangeReader {
  findByUserWithClockInBetween(
    userId: string,
    start: Date,
    end: Date,
  ): Promise<WorkSessionRecord[]>;
}

// ---------------------------------------------------------------------------
// Pay (admin-only territory — these expose rate, so they are wired only into
// the pay service, never an employee-facing path)
// ---------------------------------------------------------------------------

export interface PayrollUser {
  id: string;
  name: string | null;
  /** Optional so existing fakes need not supply it; the admin dashboard uses it
   *  to scope its team/charts to employees (the raw pay API is unaffected). */
  role?: RoleValue;
  /** null = rate not yet set by an admin (surfaced as "rate unset", not $0). */
  rateCents: number | null;
}

export interface PayrollUserDirectory {
  findWithRate(userId: string): Promise<PayrollUser | null>;
  listActiveWithRates(): Promise<PayrollUser[]>;
}

/** Narrow read the pay service needs over OvertimeApproval rows. */
export interface OvertimePeriodReader {
  listForUserInRange(
    userId: string,
    startWorkDate: string,
    endWorkDate: string,
  ): Promise<OvertimeApprovalRecord[]>;
}

/** A currently-open session (no clockOut), for the admin team-status column. */
export interface OpenSessionRow {
  userId: string;
  location: SessionLocation;
  /** When the person clocked in — shown as "since HH:mm" on the team overview. */
  clockIn: Date;
}

/** Whole-company read of open sessions — admin-only (the team overview). */
export interface OpenSessionReader {
  listOpenSessions(): Promise<OpenSessionRow[]>;
}

// ---------------------------------------------------------------------------
// Transactional unit of work
// ---------------------------------------------------------------------------

/** The repository bundle handed to a transaction body — every write made
 *  through these lands in the same database transaction. */
export interface TxRepos {
  sessions: SessionRepository;
  tasks: TaskRepository;
  intervals: IntervalRepository;
  audit: AuditLogRepository;
  users: UserRepository;
  overtime: OvertimeRepository;
  paySchedule?: PayScheduleRepository;
}

// ---------------------------------------------------------------------------
// Pay schedule (singleton configuration)
// ---------------------------------------------------------------------------

export type PayFrequencyValue = "BIWEEKLY" | "MONTHLY";

/** The persisted schedule, with dates as YYYY-MM-DD strings (the repo maps the
 *  @db.Date column). Exactly one of anchorPayday / dayOfMonth is non-null. */
export interface PayScheduleRecord {
  frequency: PayFrequencyValue;
  anchorPayday: string | null;
  dayOfMonth: number | null;
}

/** A validated write — a discriminated shape mirroring the frequency. */
export type PayScheduleWrite =
  | { frequency: "BIWEEKLY"; anchorPayday: string }
  | { frequency: "MONTHLY"; dayOfMonth: number };

export interface PayScheduleRepository {
  /** The singleton schedule, or null when unconfigured. */
  get(): Promise<PayScheduleRecord | null>;
  /** Insert or update the singleton row, stamping the editing admin. */
  upsert(input: PayScheduleWrite, updatedById: string): Promise<PayScheduleRecord>;
}

export interface UnitOfWork {
  /** Runs `fn` atomically: all writes commit together or none do. */
  run<T>(fn: (repos: TxRepos) => Promise<T>): Promise<T>;
}

// ---------------------------------------------------------------------------
// GitHub issue cache (read-only mirror feeding the picker)
// ---------------------------------------------------------------------------

/** A normalized open issue as returned by the GitHub source. */
export interface RawIssue {
  /** "owner/name". */
  repo: string;
  issueNumber: number;
  title: string;
  url: string;
  state: string;
  githubUpdatedAt: Date;
}

export interface IssueSource {
  /**
   * A COMPLETE snapshot of the org's currently-open issues. Throws
   * GitHubUnavailableError on any failure (network, auth, timeout, or an error
   * mid-pagination) — it never returns a partially-fetched list. That
   * all-or-nothing contract is what lets the sync service safely treat "cached
   * but absent from the snapshot" as "closed" (see githubSync.service).
   */
  fetchOpenIssues(): Promise<RawIssue[]>;
}

export interface CachedIssueRecord {
  repo: string;
  issueNumber: number;
  title: string;
  url: string;
  state: string;
  isOpen: boolean;
  githubUpdatedAt: Date;
  syncedAt: Date;
}

export interface CachedIssueKey {
  repo: string;
  issueNumber: number;
}

export interface CachedIssueRepository {
  /** Insert or update by (repo, issueNumber); marks the row open, stamps syncedAt. */
  upsert(issue: RawIssue, syncedAt: Date): Promise<void>;
  /** Currently-open cached issues, optionally scoped to one repo. */
  listOpen(filter?: { repo?: string }): Promise<CachedIssueRecord[]>;
  /** A single currently-open cached issue, or null. */
  findOpen(repo: string, issueNumber: number): Promise<CachedIssueRecord | null>;
  /** Flip the given issues to isOpen = false; returns how many rows changed. */
  markClosed(keys: CachedIssueKey[], at: Date): Promise<number>;
}

/**
 * The narrow read the work-start path uses to freeze the cached title/url onto
 * a Task at logging time. CachedIssueRepository satisfies this structurally.
 */
export interface IssueCacheReader {
  findOpen(
    repo: string,
    issueNumber: number,
  ): Promise<{ title: string; url: string } | null>;
}
