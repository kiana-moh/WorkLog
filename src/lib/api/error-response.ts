import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { DomainError, RateLimitedError } from "@/lib/services/errors";

/**
 * Maps thrown errors to a consistent JSON error shape:
 *   { error: { code, message } }
 * Domain error codes translate to stable HTTP statuses; anything unexpected
 * becomes an opaque 500 — stack traces and internal details never leave the
 * server (they are logged instead).
 */
const STATUS_BY_CODE: Record<string, number> = {
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  ACCOUNT_DEACTIVATED: 403,
  INVALID_PAY_INPUT: 400,
  USER_NOT_FOUND: 404,
  OVERTIME_NOT_FOUND: 404,
  OVERTIME_ALREADY_REVIEWED: 409,
  ALREADY_CLOCKED_IN: 409,
  NOT_CLOCKED_IN: 409,
  INVALID_CLOCK_OUT: 422,
  ALREADY_RUNNING_INTERVAL: 409,
  NO_RUNNING_INTERVAL: 409,
  INTERVAL_STILL_RUNNING: 409,
  TASK_ARCHIVED: 409,
  INVALID_INTERVAL_END: 422,
  INTERVAL_OVERLAP: 409,
  INTERVAL_OUTSIDE_SESSION: 422,
  SESSION_NOT_FOUND: 404,
  SESSION_STILL_OPEN: 409,
  SESSION_OVERLAP: 409,
  TASK_NOT_FOUND: 404,
  INTERVAL_NOT_FOUND: 404,
  RATE_LIMITED: 429,
  GITHUB_UNAVAILABLE: 503,
};

function errorJson(code: string, message: string, status: number): NextResponse {
  return NextResponse.json({ error: { code, message } }, { status });
}

export function toErrorResponse(error: unknown): NextResponse {
  if (error instanceof RateLimitedError) {
    // Same JSON envelope as any domain error, plus the standard Retry-After
    // header so a well-behaved client can back off for the right duration.
    const res = errorJson(error.code, error.message, 429);
    res.headers.set("Retry-After", String(error.retryAfterSeconds));
    return res;
  }

  if (error instanceof DomainError) {
    const status = STATUS_BY_CODE[error.code];
    if (status !== undefined) {
      return errorJson(error.code, error.message, status);
    }
    // A domain error without a mapping is a programming oversight; treat as
    // internal rather than guessing a status.
    console.error(`[api] DomainError with unmapped code ${error.code}:`, error);
    return errorJson("INTERNAL_ERROR", "An unexpected error occurred", 500);
  }

  if (error instanceof ZodError) {
    const message = error.issues
      .map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`)
      .join("; ");
    return errorJson("INVALID_REQUEST", message, 400);
  }

  // Request.json() throws SyntaxError on malformed JSON bodies.
  if (error instanceof SyntaxError) {
    return errorJson("INVALID_REQUEST", "Request body must be valid JSON", 400);
  }

  console.error("[api] Unhandled error:", error);
  return errorJson("INTERNAL_ERROR", "An unexpected error occurred", 500);
}
