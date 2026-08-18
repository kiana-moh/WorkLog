/**
 * Seed the CachedIssue table with fake "GitHub" issues for local development.
 *
 *   npm run seed:issues
 *
 * The real issue set is populated by the GitHub sync cron
 * (githubSyncService.syncOpenIssues), which needs a working GITHUB_TOKEN/org.
 * Until that integration is live, this fills the issue picker with realistic
 * rows so the "start work on an issue" flow can be exercised end to end.
 *
 * Idempotent: upserts on the (repo, issueNumber) unique key, so re-running
 * refreshes the same rows instead of duplicating them. Rows are written with
 * isOpen=true so they show up in the picker (GET /api/github/issues reads only
 * isOpen rows). A failed real sync does not delete them — the sync reconciles
 * (closes) rows only when it successfully fetches a full GitHub snapshot.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const org = process.env.GITHUB_ORG?.trim() || "example-org";

type SeedIssue = { repo: string; issueNumber: number; title: string };

// A spread across a few repos so repo-filtering in the picker is exercisable.
const ISSUES: SeedIssue[] = [
  { repo: "web-app", issueNumber: 101, title: "Fix login redirect loop on Safari" },
  { repo: "web-app", issueNumber: 102, title: "Add dark-mode toggle to settings" },
  { repo: "web-app", issueNumber: 118, title: "Dashboard charts render off-screen on mobile" },
  { repo: "api", issueNumber: 42, title: "Rate-limit the /export endpoint" },
  { repo: "api", issueNumber: 57, title: "Return 409 on duplicate invoice number" },
  { repo: "api", issueNumber: 63, title: "Migrate auth middleware to async handlers" },
  { repo: "infra", issueNumber: 9, title: "Rotate staging database credentials" },
  { repo: "infra", issueNumber: 14, title: "Add healthcheck to the nginx container" },
  { repo: "mobile", issueNumber: 7, title: "Push notifications not delivered on Android 14" },
  { repo: "mobile", issueNumber: 21, title: "Crash when opening timesheet offline" },
];

async function main(): Promise<number> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("Refusing: DATABASE_URL is not set in the environment/.env.");
    return 1;
  }

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  const now = new Date();
  try {
    for (const issue of ISSUES) {
      const repo = `${org}/${issue.repo}`;
      const url = `https://github.com/${repo}/issues/${issue.issueNumber}`;
      await prisma.cachedIssue.upsert({
        where: { repo_issueNumber: { repo, issueNumber: issue.issueNumber } },
        update: {
          title: issue.title,
          url,
          state: "open",
          isOpen: true,
          githubUpdatedAt: now,
          syncedAt: now,
        },
        create: {
          repo,
          issueNumber: issue.issueNumber,
          title: issue.title,
          url,
          state: "open",
          isOpen: true,
          githubUpdatedAt: now,
          syncedAt: now,
        },
      });
      console.log(`  upserted ${repo}#${issue.issueNumber} — ${issue.title}`);
    }
    console.log(`\nDone — seeded ${ISSUES.length} open issues under "${org}/".`);
    return 0;
  } finally {
    await prisma.$disconnect();
  }
}

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    console.error("Seeding failed:", error);
    process.exit(1);
  });
