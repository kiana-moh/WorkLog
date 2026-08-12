import { env } from "@/lib/env";
import { auditLogRepo } from "@/lib/repositories/auditLog.repo";
import { taskRepo } from "@/lib/repositories/task.repo";
import { unitOfWork } from "@/lib/repositories/uow";
import { workIntervalRepo } from "@/lib/repositories/workInterval.repo";
import { workSessionRepo } from "@/lib/repositories/workSession.repo";
import { createSessionService } from "./session.service";
import { createTimesheetService } from "./timesheet.service";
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
});

// Read model for the employee "Today" surface (server-side page data).
export const timesheetService = createTimesheetService({
  sessions: workSessionRepo,
  intervals: workIntervalRepo,
  tasks: taskRepo,
  getTimeZone: () => env.APP_TIMEZONE,
});

// Referenced here so the append-only port stays part of the composition root
// even before any service outside transactions needs it directly.
export { auditLogRepo };
