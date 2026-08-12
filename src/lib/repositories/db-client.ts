import type { Prisma, PrismaClient } from "@/generated/prisma/client";

/**
 * What every repository factory accepts: the root client or a transaction
 * handle. Binding repos to a Prisma.TransactionClient is how the unit of work
 * makes all their writes land in one transaction.
 */
export type Db = PrismaClient | Prisma.TransactionClient;
