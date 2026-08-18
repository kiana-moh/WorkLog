-- CreateEnum
CREATE TYPE "PayFrequency" AS ENUM ('BIWEEKLY', 'MONTHLY');

-- CreateTable
CREATE TABLE "PaySchedule" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "frequency" "PayFrequency" NOT NULL,
    "anchorPayday" DATE,
    "dayOfMonth" INTEGER,
    "updatedById" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "PaySchedule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PaySchedule_updatedById_idx" ON "PaySchedule"("updatedById");

-- AddForeignKey
ALTER TABLE "PaySchedule" ADD CONSTRAINT "PaySchedule_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
