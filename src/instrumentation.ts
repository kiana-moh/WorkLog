/**
 * Next.js instrumentation hook: runs once when the server boots (dev and
 * production), before any request is served. Validating the env here makes
 * startup fail loudly if required configuration is missing, instead of
 * erroring at first use deep in a request.
 */
export async function register(): Promise<void> {
  // The hook also fires for the edge runtime, where Node APIs (and our full
  // env) are unavailable; only validate in the Node.js server process.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { validateEnv } = await import("@/lib/env");
    const env = validateEnv();

    // Never let the dev auth fallback be silently on. It cannot activate in
    // production (guarded on NODE_ENV), but announce it loudly when it can.
    if (env.NODE_ENV === "development" && env.DEV_FAKE_USER_ID) {
      console.warn(
        `[auth] ⚠ DEV fake-auth fallback ACTIVE — unauthenticated requests are ` +
          `treated as user "${env.DEV_FAKE_USER_ID}" (role ` +
          `${env.DEV_FAKE_USER_ROLE ?? "EMPLOYEE"}). Development only.`,
      );
    }
  }
}
