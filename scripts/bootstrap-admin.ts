/**
 * One-off, idempotent admin bootstrap.
 *
 *   npm run bootstrap:admin -- <email>
 *
 * Solves the first-admin problem: everyone who signs in via Entra starts as
 * EMPLOYEE, so there is initially no admin and no admin route to promote one.
 *
 * Intended flow:
 *   1. The first admin signs in once via Entra (creating their User row).
 *   2. An operator runs this script once against the database to promote them.
 *   3. Thereafter that admin uses the in-app admin capabilities.
 *
 * No admin email is hardcoded in app code — it is always an explicit argument.
 * Runs against the same Postgres the app uses (DATABASE_URL); the compose DB is
 * reachable on localhost:5432, or via the compose network for a one-off.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

async function main(): Promise<number> {
  const email = process.argv[2]?.trim();
  if (!email || !email.includes("@")) {
    console.error("Refusing: a valid email argument is required.");
    console.error("Usage: npm run bootstrap:admin -- <email>");
    return 1;
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("Refusing: DATABASE_URL is not set in the environment/.env.");
    return 1;
  }

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      console.error(
        `No user found with email "${email}".\n` +
          `They must sign in via Entra at least once (to create their user ` +
          `row) before they can be promoted. Then re-run this command.`,
      );
      return 2;
    }

    if (user.role === "ADMIN") {
      console.log(`No change: ${email} (id=${user.id}) is already ADMIN.`);
      return 0;
    }

    console.log(`Before: ${email} (id=${user.id}) role=${user.role}`);
    const updated = await prisma.user.update({
      where: { email },
      data: { role: "ADMIN" },
    });
    console.log(`After:  ${email} (id=${updated.id}) role=${updated.role}`);
    console.log("Done — this user is now an administrator.");
    return 0;
  } finally {
    await prisma.$disconnect();
  }
}

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    console.error("Bootstrap failed:", error);
    process.exit(1);
  });
