import { prisma } from "@/lib/db";
import type {
  NewOvertimeApproval,
  OvertimeApprovalRecord,
  OvertimeReview,
} from "@/lib/services/ports";
import type { Db } from "./db-client";

/**
 * Thin data access for OvertimeApproval.
 *
 * workDate is a @db.Date column; the service traffics in "YYYY-MM-DD" strings.
 * We store the calendar day as UTC midnight and read it back from the UTC
 * components, so the string round-trips exactly regardless of server timezone.
 */
function workDateToDate(workDate: string): Date {
  return new Date(`${workDate}T00:00:00.000Z`);
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function dateToWorkDate(date: Date): string {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

type PrismaOvertimeRow = {
  id: string;
  userId: string;
  workDate: Date;
  totalMinutes: number;
  status: OvertimeApprovalRecord["status"];
  reviewedById: string | null;
  reviewedAt: Date | null;
  note: string | null;
};

function toRecord(row: PrismaOvertimeRow): OvertimeApprovalRecord {
  return {
    id: row.id,
    userId: row.userId,
    workDate: dateToWorkDate(row.workDate),
    totalMinutes: row.totalMinutes,
    status: row.status,
    reviewedById: row.reviewedById,
    reviewedAt: row.reviewedAt,
    note: row.note,
  };
}

export function makeOvertimeApprovalRepo(db: Db) {
  return {
    async findByUserAndDate(
      userId: string,
      workDate: string,
    ): Promise<OvertimeApprovalRecord | null> {
      const row = await db.overtimeApproval.findUnique({
        where: { userId_workDate: { userId, workDate: workDateToDate(workDate) } },
      });
      return row ? toRecord(row) : null;
    },

    async create(data: NewOvertimeApproval): Promise<OvertimeApprovalRecord> {
      const row = await db.overtimeApproval.create({
        data: {
          userId: data.userId,
          workDate: workDateToDate(data.workDate),
          totalMinutes: data.totalMinutes,
        },
      });
      return toRecord(row);
    },

    async updateTotalMinutes(
      id: string,
      totalMinutes: number,
    ): Promise<OvertimeApprovalRecord> {
      const row = await db.overtimeApproval.update({
        where: { id },
        data: { totalMinutes },
      });
      return toRecord(row);
    },

    async findById(id: string): Promise<OvertimeApprovalRecord | null> {
      const row = await db.overtimeApproval.findUnique({ where: { id } });
      return row ? toRecord(row) : null;
    },

    async review(id: string, review: OvertimeReview): Promise<OvertimeApprovalRecord> {
      const row = await db.overtimeApproval.update({
        where: { id },
        data: {
          status: review.status,
          reviewedById: review.reviewedById,
          reviewedAt: review.reviewedAt,
          note: review.note ?? null,
        },
      });
      return toRecord(row);
    },

    async listPending(): Promise<OvertimeApprovalRecord[]> {
      const rows = await db.overtimeApproval.findMany({
        where: { status: "PENDING" },
        orderBy: [{ workDate: "asc" }, { userId: "asc" }],
      });
      return rows.map(toRecord);
    },

    /** A user's approvals whose workDate falls in [start, end] inclusive. */
    async listForUserInRange(
      userId: string,
      startWorkDate: string,
      endWorkDate: string,
    ): Promise<OvertimeApprovalRecord[]> {
      const rows = await db.overtimeApproval.findMany({
        where: {
          userId,
          workDate: {
            gte: workDateToDate(startWorkDate),
            lte: workDateToDate(endWorkDate),
          },
        },
        orderBy: { workDate: "asc" },
      });
      return rows.map(toRecord);
    },
  };
}

/** Default instance bound to the root client. */
export const overtimeApprovalRepo = makeOvertimeApprovalRepo(prisma);
