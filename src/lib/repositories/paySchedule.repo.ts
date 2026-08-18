import { prisma } from "@/lib/db";
import type { PayScheduleRecord, PayScheduleWrite } from "@/lib/services/ports";
import type { Db } from "./db-client";

/**
 * Thin data access for the PaySchedule singleton (id is always "singleton").
 *
 * anchorPayday is a @db.Date column; the service traffics in "YYYY-MM-DD"
 * strings. We store the calendar day as UTC midnight and read it back from the
 * UTC components, so the string round-trips exactly regardless of server
 * timezone (same convention as overtimeApproval.repo).
 */
const SINGLETON_ID = "singleton";

function toDate(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function fromDate(date: Date): string {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

type PrismaPayScheduleRow = {
  frequency: PayScheduleRecord["frequency"];
  anchorPayday: Date | null;
  dayOfMonth: number | null;
};

function toRecord(row: PrismaPayScheduleRow): PayScheduleRecord {
  return {
    frequency: row.frequency,
    anchorPayday: row.anchorPayday ? fromDate(row.anchorPayday) : null,
    dayOfMonth: row.dayOfMonth,
  };
}

/** Splits a validated write into the columns, nulling the unused discriminant. */
function toColumns(input: PayScheduleWrite): {
  frequency: PayScheduleRecord["frequency"];
  anchorPayday: Date | null;
  dayOfMonth: number | null;
} {
  if (input.frequency === "BIWEEKLY") {
    return { frequency: "BIWEEKLY", anchorPayday: toDate(input.anchorPayday), dayOfMonth: null };
  }
  return { frequency: "MONTHLY", anchorPayday: null, dayOfMonth: input.dayOfMonth };
}

export function makePayScheduleRepo(db: Db) {
  return {
    async get(): Promise<PayScheduleRecord | null> {
      const row = await db.paySchedule.findUnique({ where: { id: SINGLETON_ID } });
      return row ? toRecord(row) : null;
    },

    async upsert(input: PayScheduleWrite, updatedById: string): Promise<PayScheduleRecord> {
      const cols = toColumns(input);
      const row = await db.paySchedule.upsert({
        where: { id: SINGLETON_ID },
        create: { id: SINGLETON_ID, ...cols, updatedById },
        update: { ...cols, updatedById },
      });
      return toRecord(row);
    },
  };
}

/** Default instance bound to the root client. */
export const payScheduleRepo = makePayScheduleRepo(prisma);
