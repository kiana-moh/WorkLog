-- Integrity invariants for the PaySchedule singleton that Prisma's schema
-- language cannot express, matching the style of `integrity_constraints`.

-- There is at most one schedule, and its id is the fixed sentinel.
ALTER TABLE "PaySchedule"
  ADD CONSTRAINT "PaySchedule_singleton" CHECK ("id" = 'singleton');

-- Exactly the right discriminated column is populated for the frequency:
-- BIWEEKLY carries an anchor payday; MONTHLY carries a day-of-month.
ALTER TABLE "PaySchedule"
  ADD CONSTRAINT "PaySchedule_shape" CHECK (
    ("frequency" = 'BIWEEKLY' AND "anchorPayday" IS NOT NULL AND "dayOfMonth" IS NULL)
    OR
    ("frequency" = 'MONTHLY' AND "dayOfMonth" IS NOT NULL AND "anchorPayday" IS NULL)
  );

-- A day-of-month payday is a real calendar day slot (month-end clamping is
-- applied at read time in payPeriod.ts).
ALTER TABLE "PaySchedule"
  ADD CONSTRAINT "PaySchedule_dayOfMonth_range"
  CHECK ("dayOfMonth" IS NULL OR ("dayOfMonth" BETWEEN 1 AND 31));
