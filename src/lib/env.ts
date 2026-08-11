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
