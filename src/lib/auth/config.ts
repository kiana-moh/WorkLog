import { PrismaAdapter } from "@auth/prisma-adapter";
import NextAuth from "next-auth";
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";

/**
 * NextAuth v5 (Auth.js) configuration — the authentication boundary.
 *
 * Passed as a FUNCTION so config construction (and therefore env access) is
 * deferred to request time rather than module import. `next build` evaluates
 * route modules that transitively import this without secrets present; the
 * plain-object form would touch the env proxy at import and fail the build.
 *
 * Database session strategy: sessions are persisted in Postgres (the Session
 * table, via the Prisma adapter) and can be revoked server-side — the right
 * choice for a payroll tool. Roles are read from the database User row in the
 * session callback and surfaced onto the session; role never originates from
 * the client or a token.
 */
export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  adapter: PrismaAdapter(prisma),
  session: { strategy: "database" },
  secret: env.NEXTAUTH_SECRET,
  // Behind the Docker port mapping / reverse proxy, trust the forwarded host.
  trustHost: true,
  providers: [
    MicrosoftEntraID({
      clientId: env.AZURE_AD_CLIENT_ID,
      clientSecret: env.AZURE_AD_CLIENT_SECRET,
      // Restrict sign-in to the configured tenant (omit for multi-tenant/common).
      issuer: `https://login.microsoftonline.com/${env.AZURE_AD_TENANT_ID}/v2.0`,
    }),
  ],
  callbacks: {
    /**
     * Database strategy: `user` is the persisted Prisma User row, so id and
     * role are authoritative from the DB. This is the ONLY place role is put
     * on the session — it is never trusted from the client or a token.
     */
    session({ session, user }) {
      session.user.id = user.id;
      session.user.role = user.role;
      return session;
    },
  },
}));
