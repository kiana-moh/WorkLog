import { prisma } from "@/lib/db";
import type { TxRepos, UnitOfWork } from "@/lib/services/ports";
import { makeAuditLogRepo } from "./auditLog.repo";
import { makeOvertimeApprovalRepo } from "./overtimeApproval.repo";
import { makePayScheduleRepo } from "./paySchedule.repo";
import { makeTaskRepo } from "./task.repo";
import { makeUserRepo } from "./user.repo";
import { makeWorkIntervalRepo } from "./workInterval.repo";
import { makeWorkSessionRepo } from "./workSession.repo";

/**
 * Production UnitOfWork: wraps prisma.$transaction and hands the body a repo
 * bundle bound to the transaction handle, so every write inside `run` commits
 * or rolls back together.
 */
export const unitOfWork: UnitOfWork = {
  run<T>(fn: (repos: TxRepos) => Promise<T>): Promise<T> {
    return prisma.$transaction((tx) =>
      fn({
        sessions: makeWorkSessionRepo(tx),
        tasks: makeTaskRepo(tx),
        intervals: makeWorkIntervalRepo(tx),
        audit: makeAuditLogRepo(tx),
        users: makeUserRepo(tx),
        overtime: makeOvertimeApprovalRepo(tx),
        paySchedule: makePayScheduleRepo(tx),
      }),
    );
  },
};
