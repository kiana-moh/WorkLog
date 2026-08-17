import { env } from "@/lib/env";
import { githubIssueSource } from "@/lib/github/client";
import { auditLogRepo } from "@/lib/repositories/auditLog.repo";
import { cachedIssueRepo } from "@/lib/repositories/cachedIssue.repo";
import { overtimeApprovalRepo } from "@/lib/repositories/overtimeApproval.repo";
import { payScheduleRepo } from "@/lib/repositories/paySchedule.repo";
import { taskRepo } from "@/lib/repositories/task.repo";
import { unitOfWork } from "@/lib/repositories/uow";
import { userRepo } from "@/lib/repositories/user.repo";
import { workIntervalRepo } from "@/lib/repositories/workInterval.repo";
import { workSessionRepo } from "@/lib/repositories/workSession.repo";
import { createGitHubSyncService } from "./githubSync.service";
import { createMyPayService } from "./myPay.service";
import { createOvertimeService } from "./overtime.service";
import { createPayService } from "./pay.service";
import { createPayScheduleService } from "./paySchedule.service";
import { createSessionService } from "./session.service";
import { createTimesheetService } from "./timesheet.service";
import { createUserService } from "./user.service";
import { createWorkService } from "./work.service";

/**
 * Production wiring: services bound to the real Prisma-backed repositories, the
 * prisma.$transaction unit of work, and the real GitHub client. Tests construct
 * services directly with in-memory fakes instead.
 */
export const sessionService = createSessionService(
  workSessionRepo,
  workIntervalRepo,
  unitOfWork,
);

export const workService = createWorkService({
  sessions: workSessionRepo,
  tasks: taskRepo,
  intervals: workIntervalRepo,
  uow: unitOfWork,
  // Freeze cached issue title/url onto tasks at work-start time.
  issueCache: cachedIssueRepo,
});

export const githubSyncService = createGitHubSyncService({
  source: githubIssueSource,
  cache: cachedIssueRepo,
});

export const userService = createUserService({ uow: unitOfWork });

// Admin-only: the company pay-schedule singleton that drives every pay period.
export const payScheduleService = createPayScheduleService({
  schedule: payScheduleRepo,
  uow: unitOfWork,
});

// Read model for the employee "Today" surface (server-side page data).
export const timesheetService = createTimesheetService({
  sessions: workSessionRepo,
  intervals: workIntervalRepo,
  tasks: taskRepo,
  getTimeZone: () => env.APP_TIMEZONE,
});

export const overtimeService = createOvertimeService({
  sessions: workSessionRepo,
  overtime: overtimeApprovalRepo,
  users: userRepo,
  uow: unitOfWork,
  // Lazy getters so env is not read at module load (build-safe); resolved per
  // request. `env` is imported only for these closures.
  getTimeZone: () => env.APP_TIMEZONE,
  getOvertimeThreshold: () => env.OVERTIME_THRESHOLD_MINUTES,
});

// Admin-only: exposes rate and computed pay. Never wire into an employee route.
export const payService = createPayService({
  sessions: workSessionRepo,
  overtime: overtimeApprovalRepo,
  users: userRepo,
  getTimeZone: () => env.APP_TIMEZONE,
  getOvertimeThreshold: () => env.OVERTIME_THRESHOLD_MINUTES,
});

// Employee self-service pay view. Safe bridge to payService: the route passes
// the SESSION user's own id, so it can only ever compute the caller's own pay.
export const myPayService = createMyPayService({
  pay: payService,
  schedule: payScheduleService,
  getTimeZone: () => env.APP_TIMEZONE,
});

// Referenced here so the append-only port stays part of the composition root
// even before any service outside transactions needs it directly.
export { auditLogRepo };
