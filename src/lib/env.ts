import { z } from "zod";

/**
 * Server-side environment configuration.
 *
 * Parsed and validated once at module load. Import this module (directly or
 * transitively) instead of reading process.env anywhere else, so a missing or
 * malformed variable fails the boot loudly rather than surfacing as an
 * undefined value deep inside request handling.
 *
 * This module must never be imported from client components: none of these
 * values are NEXT_PUBLIC_ and several are secrets.
 */

function isValidIanaTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),

  /** PostgreSQL connection string used by Prisma. */
  DATABASE_URL: z
    .url({ error: "must be a valid postgresql:// connection URL" })
    .refine((url) => url.startsWith("postgresql://") || url.startsWith("postgres://"), {
      error: "must use the postgresql:// scheme",
    }),

  /** Secret used by NextAuth to sign/encrypt session tokens. */
  NEXTAUTH_SECRET: z.string().min(32, {
    error: "must be at least 32 characters (generate with: openssl rand -base64 32)",
  }),

  /** Canonical public URL of this deployment, used for OAuth callbacks. */
  NEXTAUTH_URL: z.url({ error: "must be a valid URL, e.g. http://localhost:3000" }),

  /**
   * Display name shown in the title bar, header, and sign-in copy, and used as
   * the logo's text fallback. Defaults to the product name "Worklog"; a company
   * sets this to their own name in their (gitignored) .env.
   */
  COMPANY_NAME: z.string().min(1).default("Worklog"),

  /**
   * Daily overtime threshold in minutes (default 8h). Clocked minutes beyond
   * this on a calendar day (in APP_TIMEZONE) are overtime. Payroll-affecting —
   * threaded through the pay and overtime services.
   */
  OVERTIME_THRESHOLD_MINUTES: z.coerce
    .number()
    .int()
    .positive({ error: "must be a positive integer number of minutes" })
    .default(480),

  /** Microsoft Entra ID (Azure AD) app registration for SSO. */
  AZURE_AD_CLIENT_ID: z.string().min(1, { error: "is required" }),
  AZURE_AD_CLIENT_SECRET: z.string().min(1, { error: "is required" }),
  AZURE_AD_TENANT_ID: z.string().min(1, { error: "is required" }),

  /** GitHub access for pulling org activity via Octokit. */
  GITHUB_TOKEN: z.string().min(1, { error: "is required" }),
  GITHUB_ORG: z.string().min(1, { error: "is required" }),

  /**
   * Shared secret authenticating the internal cron endpoints
   * (/api/internal/cron/*). Set in production wherever the cron container runs;
   * those endpoints refuse to act (503) when it is unset. Not needed for local
   * development, so it is optional here — but at least 16 chars when present.
   */
  CRON_SECRET: z.string().min(16, { error: "must be at least 16 characters" }).optional(),

  /**
   * IANA timezone all payroll-period boundaries are computed in. Neutral
   * default (UTC); set to your business locale, e.g. America/Toronto.
   */
  APP_TIMEZONE: z
    .string()
    .default("UTC")
    .refine(isValidIanaTimeZone, {
      error: "must be a valid IANA timezone, e.g. America/Toronto",
    }),

  /**
   * Development-only escape hatch: pretend this user id is signed in so API
   * routes can be exercised before NextAuth is wired up. Ignored outside
   * NODE_ENV=development (see src/lib/auth/guard.ts).
   */
  DEV_FAKE_USER_ID: z.string().min(1).optional(),

  /**
   * Development-only: the role the faked dev user assumes (default EMPLOYEE).
   * Set to ADMIN to exercise admin-gated routes locally. Ignored outside
   * NODE_ENV=development.
   */
  DEV_FAKE_USER_ROLE: z.enum(["ADMIN", "EMPLOYEE"]).optional(),

  /**
   * TEMPORARY: enables the "Dev sign-in (bypass Microsoft)" button on the
   * sign-in page, minting a real database session for a seeded admin user so
   * the app can be used before the Entra ID app registration exists. Only
   * honored when NEXTAUTH_URL points at localhost (see src/lib/auth/dev-bypass).
   * Remove this and the bypass module once Entra is wired up. NEVER set "true"
   * in a real deployment.
   */
  DEV_AUTH_BYPASS: z.enum(["true", "false"]).optional(),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    const message =
      `Invalid or missing environment variables:\n${details}\n` +
      `Fix your .env file (see .env.example for documentation) and restart.`;
    console.error(`\n[env] ${message}\n`);
    // Exit rather than throw: Next.js keeps the server process alive (serving
    // 500s) after a failed instrumentation hook, and a crash-looping container
    // is a much clearer operational signal than a half-up server.
    process.exit(1);
  }
  return parsed.data;
}

let cached: Env | null = null;

/**
 * Validates the environment (once) and returns it. The instrumentation hook
 * calls this at server boot so misconfiguration kills the process before any
 * request is served.
 */
export function validateEnv(): Env {
  cached ??= loadEnv();
  return cached;
}

/**
 * Lazy view over the validated environment. Importing this module is
 * side-effect-free: validation runs on first property access (or earlier, at
 * boot, via validateEnv() in instrumentation). That matters because
 * `next build` loads route modules in an environment without secrets — the
 * build must not demand them; the running server must.
 */
export const env: Env = new Proxy({} as Env, {
  get(_target, prop) {
    return validateEnv()[prop as keyof Env];
  },
});
