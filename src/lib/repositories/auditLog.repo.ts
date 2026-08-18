import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import type { AuditEntry } from "@/lib/services/ports";
import type { Db } from "./db-client";

/**
 * Append-only data access for AuditLog. Deliberately exposes nothing but
 * `append` — audit rows are never updated or deleted, by anyone.
 */
export function makeAuditLogRepo(db: Db) {
  return {
    async append(entry: AuditEntry): Promise<void> {
      await db.auditLog.create({
        data: {
          entityType: entry.entityType,
          entityId: entry.entityId,
          action: entry.action,
          actorId: entry.actorId,
          changes: entry.changes as Prisma.InputJsonValue,
        },
      });
    },
  };
}

/** Default instance bound to the root client. */
export const auditLogRepo = makeAuditLogRepo(prisma);
