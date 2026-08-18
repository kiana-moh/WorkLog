/**
 * Typed domain errors. Services throw these; the API layer maps `code` to an
 * HTTP status (src/lib/api/error-response.ts). Codes are part of the API
 * contract — treat them as stable identifiers, not display text.
 */
export abstract class DomainError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = new.target.name;
    this.code = code;
  }
}

export class UnauthorizedError extends DomainError {
  constructor(message = "Authentication required") {
    super("UNAUTHORIZED", message);
  }
}

export class AlreadyClockedInError extends DomainError {
  constructor(message = "You already have an open work session") {
    super("ALREADY_CLOCKED_IN", message);
  }
}

export class NotClockedInError extends DomainError {
  constructor(message = "You have no open work session to clock out of") {
    super("NOT_CLOCKED_IN", message);
  }
}

export class InvalidClockOutError extends DomainError {
  constructor(message = "Clock-out time must be after clock-in time") {
    super("INVALID_CLOCK_OUT", message);
  }
}

export class ForbiddenError extends DomainError {
  constructor(message = "You do not have access to this resource") {
    super("FORBIDDEN", message);
  }
}

/**
 * A signed-in user whose account has been deactivated (User.active = false).
 * Distinct from ForbiddenError so the client can tell "not allowed here" from
 * "your account is disabled". Maps to 403.
 */
export class AccountDeactivatedError extends DomainError {
  constructor(message = "Your account has been deactivated") {
    super("ACCOUNT_DEACTIVATED", message);
  }
}

export class UserNotFoundError extends DomainError {
  constructor(message = "User not found") {
    super("USER_NOT_FOUND", message);
  }
}

export class OvertimeNotFoundError extends DomainError {
  constructor(message = "Overtime record not found") {
    super("OVERTIME_NOT_FOUND", message);
  }
}

export class OvertimeAlreadyReviewedError extends DomainError {
  constructor(message = "This overtime record has already been decided") {
    super("OVERTIME_ALREADY_REVIEWED", message);
  }
}

/**
 * Invalid input to the pay service (malformed/backwards period, bad overtime
 * multiplier). These are programmer-bug backstops — the pay routes Zod-validate
 * first — so this should rarely surface; mapped to 400 if it ever does.
 */
export class InvalidPayInputError extends DomainError {
  constructor(message: string) {
    super("INVALID_PAY_INPUT", message);
  }
}

export class AlreadyRunningIntervalError extends DomainError {
  constructor(message = "You already have work in progress — finish it first") {
    super("ALREADY_RUNNING_INTERVAL", message);
  }
}

export class NoRunningIntervalError extends DomainError {
  constructor(message = "You have no work in progress to finish") {
    super("NO_RUNNING_INTERVAL", message);
  }
}

export class InvalidIntervalEndError extends DomainError {
  constructor(message = "Finish time must be after the start time") {
    super("INVALID_INTERVAL_END", message);
  }
}

export class IntervalStillRunningError extends DomainError {
  constructor(
    message = "This interval is still running — finish it instead of editing its finish time",
  ) {
    super("INTERVAL_STILL_RUNNING", message);
  }
}

export class TaskNotFoundError extends DomainError {
  constructor(message = "Task not found") {
    super("TASK_NOT_FOUND", message);
  }
}

export class TaskArchivedError extends DomainError {
  constructor(message = "This task is archived and cannot be worked on") {
    super("TASK_ARCHIVED", message);
  }
}

export class IntervalNotFoundError extends DomainError {
  constructor(message = "Work interval not found") {
    super("INTERVAL_NOT_FOUND", message);
  }
}

/**
 * A finish-time edit would make the interval overlap another of the user's
 * intervals. The DB partial-unique index only blocks two RUNNING intervals;
 * dragging a completed interval's finish makes an overlap reachable, so the
 * service rejects it. Maps to 409.
 */
export class IntervalOverlapError extends DomainError {
  constructor(message = "This finish time overlaps another logged interval") {
    super("INTERVAL_OVERLAP", message);
  }
}

/**
 * A finish-time edit would push the interval outside its parent work session —
 * a task cannot extend past clock-out or before clock-in. Maps to 422.
 */
export class IntervalOutsideSessionError extends DomainError {
  constructor(message = "Finish time is outside the work session") {
    super("INTERVAL_OUTSIDE_SESSION", message);
  }
}

export class SessionNotFoundError extends DomainError {
  constructor(message = "Work session not found") {
    super("SESSION_NOT_FOUND", message);
  }
}

/**
 * The session being edited is still open (no clock-out). Its times must be
 * corrected by clocking out, not by editing — editing an open session would
 * race the one-open-session-per-user invariant. Maps to 409.
 */
export class SessionStillOpenError extends DomainError {
  constructor(message = "This session is still open — clock out before editing its times") {
    super("SESSION_STILL_OPEN", message);
  }
}

/**
 * A clock-in/clock-out edit would make the session overlap another of the
 * user's sessions. Two sessions may never cover the same instant. Maps to 409.
 */
export class SessionOverlapError extends DomainError {
  constructor(message = "These times overlap another work session") {
    super("SESSION_OVERLAP", message);
  }
}

/**
 * The caller exceeded a rate limit (e.g. the per-user on-demand GitHub refresh).
 * Carries the retry-after hint so the API layer can set the header. Maps to 429.
 */
export class RateLimitedError extends DomainError {
  constructor(
    readonly retryAfterSeconds: number,
    message = "Too many requests — wait before retrying",
  ) {
    super("RATE_LIMITED", message);
  }
}

/**
 * The GitHub API was unreachable, too slow, or rejected our credentials. The
 * GitHub client throws this instead of leaking a raw Octokit error; the sync
 * service catches it and degrades gracefully (the cached picker stays served),
 * so it should rarely reach the API layer. The 503 mapping is a safety net for
 * any path that does surface it.
 */
export class GitHubUnavailableError extends DomainError {
  constructor(
    message = "GitHub is currently unavailable",
    readonly cause?: unknown,
  ) {
    super("GITHUB_UNAVAILABLE", message);
  }
}
