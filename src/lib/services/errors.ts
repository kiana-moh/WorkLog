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
