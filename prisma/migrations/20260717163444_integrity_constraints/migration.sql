-- Database-level integrity invariants that Prisma's schema language cannot
-- express. These back up the service-layer rules; the DB is the last line of
-- defense for payroll correctness.

-- At most one open (not clocked-out) work session per user. Soft-deleted rows
-- are excluded: a session an admin removes from the books must not keep
-- blocking the user from clocking in.
CREATE UNIQUE INDEX "WorkSession_one_open_per_user"
  ON "WorkSession" ("userId")
  WHERE "clockOut" IS NULL
    AND "deletedAt" IS NULL;

-- At most one running (not finished) work interval per user, same reasoning.
CREATE UNIQUE INDEX "WorkInterval_one_running_per_user"
  ON "WorkInterval" ("userId")
  WHERE "endedAt" IS NULL
    AND "deletedAt" IS NULL;

-- A closed session must end strictly after it starts.
ALTER TABLE "WorkSession"
  ADD CONSTRAINT "WorkSession_clockOut_after_clockIn"
  CHECK ("clockOut" IS NULL OR "clockOut" > "clockIn");

-- A finished interval must end strictly after it starts.
ALTER TABLE "WorkInterval"
  ADD CONSTRAINT "WorkInterval_endedAt_after_startedAt"
  CHECK ("endedAt" IS NULL OR "endedAt" > "startedAt");

-- Money and durations can never be negative.
ALTER TABLE "User"
  ADD CONSTRAINT "User_rateCents_nonnegative"
  CHECK ("rateCents" IS NULL OR "rateCents" >= 0);

ALTER TABLE "OvertimeApproval"
  ADD CONSTRAINT "OvertimeApproval_totalMinutes_nonnegative"
  CHECK ("totalMinutes" >= 0);
