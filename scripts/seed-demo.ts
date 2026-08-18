/**
 * Seed a month of realistic demo data so the dashboards have something to show.
 *
 *   npm run seed:demo
 *
 * Creates 3 EMPLOYEE users (one of them is the dev-bypass "Sign in as Employee"
 * account, so that login lands on a populated Today/My-Week), gives each an
 * hourly rate, and generates ~4 weeks of weekday work: one closed WorkSession
 * per workday filled with non-overlapping WorkIntervals against a mix of
 * GitHub-issue and free-text Tasks. Some days run past 8h and get an
 * OvertimeApproval (mix of PENDING / APPROVED / REJECTED) so the admin
 * attention queue and payable-overtime totals light up.
 *
 * Idempotent: it wipes and rebuilds the demo users' work rows on every run, so
 * re-running refreshes the dataset instead of piling duplicates on top.
 *
 * All money/time invariants the app enforces are honored here:
 *   - clockOut > clockIn, endedAt > startedAt
 *   - each interval falls inside its session's [clockIn, clockOut] window
 *   - intervals never overlap (half-open [start, end) semantics)
 *   - one session / one interval per user is closed (no open rows created)
 *   - OvertimeApproval.workDate is the calendar day in APP_TIMEZONE
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { fromZonedTime } from "date-fns-tz";
import { PrismaClient } from "../src/generated/prisma/client";

const TZ = process.env.APP_TIMEZONE?.trim() || "UTC";
const DAYS_BACK = 30;

// Deterministic PRNG (mulberry32) so re-running yields the same demo dataset.
function makeRng(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = makeRng(20260817);
const pick = <T>(arr: T[]): T => arr[Math.floor(rng() * arr.length)];
const between = (lo: number, hi: number) => lo + rng() * (hi - lo);
const chance = (p: number) => rng() < p;

/** The demo employees. The first reuses the dev-bypass employee login. */
const EMPLOYEES = [
  { email: "dev-employee@example.test", name: "Dev Employee", rateCents: 3000 },
  { email: "maya.patel@example.test", name: "Maya Patel", rateCents: 3250 },
  { email: "liam.chen@example.test", name: "Liam Chen", rateCents: 2750 },
];
const ADMIN = { email: "dev-admin@example.test", name: "Dev Admin" };

const FREE_TEXT_POOL = [
  "Daily standup & planning",
  "Code review",
  "Team meeting",
  "Documentation pass",
  "Bug triage",
  "Pairing session",
];

/** UTC-noon anchor for a calendar date, safe for date-part extraction. */
function anchor(y: number, m: number, d: number): Date {
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
}
function ymd(dt: Date): string {
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}
/** A wall-clock time on `dateStr` in APP_TIMEZONE → the corresponding UTC instant. */
function localInstant(dateStr: string, hours: number, minutes: number): Date {
  const hh = String(Math.floor(hours)).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  return fromZonedTime(`${dateStr}T${hh}:${mm}:00`, TZ);
}
const minutesBetween = (a: Date, b: Date) => Math.floor((b.getTime() - a.getTime()) / 60000);

type SeedTask = { id: string };

/** Build back-to-back, non-overlapping intervals filling a [start,end] block. */
function fillBlock(
  start: Date,
  end: Date,
  tasks: SeedTask[],
  out: { startedAt: Date; endedAt: Date; taskId: string; manual: boolean }[],
): void {
  const spanMin = minutesBetween(start, end);
  if (spanMin < 25) return;
  // 1 chunk for short blocks, 2 for longer ones.
  const chunks = spanMin > 150 ? 2 : 1;
  let cursor = start.getTime();
  for (let i = 0; i < chunks; i++) {
    const remaining = end.getTime() - cursor;
    const remainingChunks = chunks - i;
    // Even-ish split, minus a small break tail on the last chunk sometimes.
    let lenMs = remaining / remainingChunks;
    if (i === chunks - 1 && chance(0.5)) {
      lenMs -= between(3, 12) * 60000; // leave a short "untracked" gap
    }
    const startedAt = new Date(cursor);
    const endedAt = new Date(Math.min(cursor + lenMs, end.getTime()));
    if (minutesBetween(startedAt, endedAt) >= 20) {
      out.push({ startedAt, endedAt, taskId: pick(tasks).id, manual: chance(0.08) });
    }
    cursor = endedAt.getTime();
  }
}

async function main(): Promise<number> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("Refusing: DATABASE_URL is not set in the environment/.env.");
    return 1;
  }
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

  try {
    // Admin reviewer (also the "Sign in as Admin" dev-bypass account).
    const admin = await prisma.user.upsert({
      where: { email: ADMIN.email },
      update: { role: "ADMIN", active: true },
      create: { email: ADMIN.email, name: ADMIN.name, role: "ADMIN", active: true },
    });

    // GitHub issues to attach some tasks to (frozen snapshot onto the Task).
    const issues = await prisma.cachedIssue.findMany({
      where: { isOpen: true },
      take: 40,
    });

    // Build the list of weekday calendar dates (in TZ) for the last DAYS_BACK days.
    const todayStr = ymd(new Date());
    const [ty, tm, td] = todayStr.split("-").map(Number);
    const todayAnchor = anchor(ty, tm, td);
    const workdays: string[] = [];
    for (let i = DAYS_BACK; i >= 1; i--) {
      const day = new Date(todayAnchor.getTime() - i * 86400000);
      const dow = day.getUTCDay(); // 0 Sun .. 6 Sat
      if (dow !== 0 && dow !== 6) workdays.push(ymd(day));
    }

    let totalSessions = 0;
    let totalIntervals = 0;
    let totalOvertime = 0;

    for (const emp of EMPLOYEES) {
      const user = await prisma.user.upsert({
        where: { email: emp.email },
        update: { role: "EMPLOYEE", active: true, rateCents: emp.rateCents },
        create: {
          email: emp.email,
          name: emp.name,
          role: "EMPLOYEE",
          active: true,
          rateCents: emp.rateCents,
        },
      });

      // Clean prior demo work for this user (FK order: intervals → sessions/tasks/OT).
      await prisma.workInterval.deleteMany({ where: { userId: user.id } });
      await prisma.overtimeApproval.deleteMany({ where: { userId: user.id } });
      await prisma.workSession.deleteMany({ where: { userId: user.id } });
      await prisma.task.deleteMany({ where: { userId: user.id } });

      // Tasks: 3 GitHub-issue tasks + 2 free-text, reused across the month.
      const tasks: SeedTask[] = [];
      const chosenIssues = [...issues].sort(() => rng() - 0.5).slice(0, 3);
      for (const iss of chosenIssues) {
        const t = await prisma.task.create({
          data: {
            userId: user.id,
            kind: "GITHUB_ISSUE",
            githubRepo: iss.repo,
            githubIssueNumber: iss.issueNumber,
            githubIssueTitle: iss.title,
            githubIssueUrl: iss.url,
            status: "ACTIVE",
          },
        });
        tasks.push(t);
      }
      for (const desc of [...FREE_TEXT_POOL].sort(() => rng() - 0.5).slice(0, 2)) {
        const t = await prisma.task.create({
          data: { userId: user.id, kind: "FREE_TEXT", description: desc, status: "ACTIVE" },
        });
        tasks.push(t);
      }

      const overtimeDays: string[] = [];

      for (const dateStr of workdays) {
        if (chance(0.12)) continue; // occasional day off

        const startHour = between(8.4, 9.4); // ~08:24–09:24
        const startMin = Math.floor((startHour % 1) * 60);
        // Most days ~8h; some short, some long (long → overtime).
        let lengthH: number;
        const roll = rng();
        if (roll < 0.22) lengthH = between(8.75, 9.5); // long day → OT
        else if (roll < 0.4) lengthH = between(7.0, 7.75); // short day
        else lengthH = between(7.9, 8.2); // normal ~8h

        const clockIn = localInstant(dateStr, Math.floor(startHour), startMin);
        const clockOut = new Date(clockIn.getTime() + lengthH * 3600000);
        const location = chance(0.65) ? "OFFICE" : "HOME";

        const session = await prisma.workSession.create({
          data: { userId: user.id, clockIn, clockOut, location },
        });
        totalSessions++;

        // Split the day around a lunch gap, then fill each block with intervals.
        const lunchStart = new Date(clockIn.getTime() + between(3.25, 4.25) * 3600000);
        const lunchEnd = new Date(lunchStart.getTime() + between(30, 55) * 60000);
        const built: { startedAt: Date; endedAt: Date; taskId: string; manual: boolean }[] = [];
        fillBlock(clockIn, lunchStart, tasks, built);
        fillBlock(lunchEnd, clockOut, tasks, built);

        for (const iv of built) {
          await prisma.workInterval.create({
            data: {
              userId: user.id,
              taskId: iv.taskId,
              workSessionId: session.id,
              startedAt: iv.startedAt,
              endedAt: iv.endedAt,
              endedAtIsManual: iv.manual,
            },
          });
          totalIntervals++;
        }

        const clockedMin = minutesBetween(clockIn, clockOut);
        if (clockedMin > 480) overtimeDays.push(dateStr);
      }

      // Overtime approvals: newest pending (attention queue), older decided.
      overtimeDays.reverse(); // most-recent first
      for (let i = 0; i < overtimeDays.length; i++) {
        const dateStr = overtimeDays[i];
        // Recompute that day's clocked minutes from the session we made.
        const dayStart = localInstant(dateStr, 0, 0);
        const dayEnd = new Date(dayStart.getTime() + 24 * 3600000);
        const sessions = await prisma.workSession.findMany({
          where: { userId: user.id, clockIn: { gte: dayStart, lt: dayEnd } },
        });
        const totalMinutes = sessions.reduce(
          (sum, s) => sum + (s.clockOut ? minutesBetween(s.clockIn, s.clockOut) : 0),
          0,
        );
        if (totalMinutes <= 480) continue;

        let status: "PENDING" | "APPROVED" | "REJECTED";
        if (i === 0) status = "PENDING"; // freshest day → needs review
        else if (i === overtimeDays.length - 1) status = "REJECTED";
        else status = "APPROVED";

        const decided = status !== "PENDING";
        await prisma.overtimeApproval.create({
          data: {
            userId: user.id,
            workDate: new Date(`${dateStr}T00:00:00Z`),
            totalMinutes,
            status,
            reviewedById: decided ? admin.id : null,
            reviewedAt: decided ? new Date() : null,
            note: status === "REJECTED" ? "Not pre-approved for this day." : null,
          },
        });
        totalOvertime++;
      }

      console.log(
        `  ${emp.name.padEnd(14)} rate $${(emp.rateCents / 100).toFixed(2)}/h — ` +
          `${tasks.length} tasks, sessions over ${workdays.length} weekdays`,
      );
    }

    console.log(
      `\nDone — ${EMPLOYEES.length} employees, ${totalSessions} sessions, ` +
        `${totalIntervals} intervals, ${totalOvertime} overtime approvals over the last ~month.`,
    );
    return 0;
  } finally {
    await prisma.$disconnect();
  }
}

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    console.error("Demo seeding failed:", error);
    process.exit(1);
  });
