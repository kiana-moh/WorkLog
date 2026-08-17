import type { Caller } from "./authz";
import { ForbiddenError } from "./errors";
import type {
  PayScheduleRecord,
  PayScheduleRepository,
  PayScheduleWrite,
  UnitOfWork,
} from "./ports";

/**
 * Company pay-schedule configuration. Reads are a plain singleton fetch; the
 * update writes the singleton row and its AuditLog atomically. Admin-only: the
 * route enforces requireAdmin, and updateSchedule re-asserts the role as
 * defence in depth (this config drives everyone's pay-period boundaries).
 *
 * Period math itself lives in the pure src/lib/payPeriod.ts; this service only
 * persists the schedule.
 */
export interface PayScheduleServiceDeps {
  schedule: PayScheduleRepository;
  uow: UnitOfWork;
}

export function createPayScheduleService({ schedule, uow }: PayScheduleServiceDeps) {
  return {
    /** The configured schedule, or null when never set. */
    getSchedule(): Promise<PayScheduleRecord | null> {
      return schedule.get();
    },

    /** Upserts the schedule + an audit row in one transaction. */
    async updateSchedule(caller: Caller, input: PayScheduleWrite): Promise<PayScheduleRecord> {
      if (caller.role !== "ADMIN") {
        throw new ForbiddenError("Administrator access required");
      }
      return uow.run(async (tx) => {
        const before = await tx.paySchedule.get();
        const after = await tx.paySchedule.upsert(input, caller.id);
        await tx.audit.append({
          entityType: "PaySchedule",
          entityId: "singleton",
          action: "UPDATE",
          actorId: caller.id,
          changes: { before, after },
        });
        return after;
      });
    },
  };
}

export type PayScheduleService = ReturnType<typeof createPayScheduleService>;
