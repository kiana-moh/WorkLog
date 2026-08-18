import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";

/**
 * TEMPORARY development sign-in bypass — REMOVE once Entra ID is wired up.
 *
 * The real auth path is Microsoft Entra ID (see src/lib/auth/config.ts). Until
 * that app registration exists, clicking "Sign in with Microsoft" hits a
 * misconfigured OAuth flow and errors. This module lets the app be used locally
 * by minting a real database session for a seeded admin user — it flows through
 * the exact same DB-session path as a genuine login (auth() reads the
 * session-token cookie and looks the Session row up via the Prisma adapter), so
 * role/active checks all behave normally.
 *
 * Gated two ways so it can never help an attacker in a real deployment:
 *   - opt-in: DEV_AUTH_BYPASS must equal "true", and
 *   - localhost-only: NEXTAUTH_URL must point at localhost/127.0.0.1.
 */

/** The seeded dev accounts the bypass can sign in as. */
export const DEV_ACCOUNTS = {
  admin: { email: "dev-admin@example.test", name: "Dev Admin", role: "ADMIN" },
  employee: {
    email: "dev-employee@example.test",
    name: "Dev Employee",
    role: "EMPLOYEE",
  },
} as const;

export type DevAccount = keyof typeof DEV_ACCOUNTS;

/** Session lifetime for the bypass session (matches a comfortable dev window). */
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function isDevBypassEnabled(): boolean {
  if (env.DEV_AUTH_BYPASS !== "true") return false;
  const url = env.NEXTAUTH_URL;
  return url.includes("localhost") || url.includes("127.0.0.1");
}

/**
 * Auth.js (database strategy) stores the raw session token as the cookie value.
 * The cookie name gains the __Secure- prefix only over HTTPS.
 */
function sessionCookieName(): string {
  return env.NEXTAUTH_URL.startsWith("https://")
    ? "__Secure-authjs.session-token"
    : "authjs.session-token";
}

/**
 * Upserts the seeded dev admin, creates a Session row, and sets the session
 * cookie. Must be called from a server action or route handler (it writes a
 * cookie). Throws if the bypass is not enabled, so it cannot be invoked by
 * accident.
 */
export async function establishDevSession(account: DevAccount): Promise<void> {
  if (!isDevBypassEnabled()) {
    throw new Error("Dev auth bypass is not enabled");
  }

  const { email, name, role } = DEV_ACCOUNTS[account];
  const user = await prisma.user.upsert({
    where: { email },
    update: { active: true },
    create: { email, name, role, active: true },
  });

  const sessionToken = randomUUID();
  const expires = new Date(Date.now() + SESSION_TTL_MS);

  await prisma.session.create({
    data: { sessionToken, userId: user.id, expires },
  });

  const cookieStore = await cookies();
  cookieStore.set(sessionCookieName(), sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: env.NEXTAUTH_URL.startsWith("https://"),
    expires,
  });
}
