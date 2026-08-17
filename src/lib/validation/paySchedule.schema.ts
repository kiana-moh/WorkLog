import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: "must be YYYY-MM-DD" });

/**
 * Body of PUT /api/admin/pay-schedule. A discriminated union so exactly the
 * right field is required per frequency — this mirrors the DB CHECK
 * `PaySchedule_shape` and the PayScheduleWrite port type.
 */
export const payScheduleSchema = z.discriminatedUnion("frequency", [
  z.object({
    frequency: z.literal("BIWEEKLY"),
    anchorPayday: isoDate,
  }),
  z.object({
    frequency: z.literal("MONTHLY"),
    dayOfMonth: z.number().int().min(1).max(31),
  }),
]);

export type PayScheduleInput = z.infer<typeof payScheduleSchema>;

/** Body of PUT /api/admin/users/[id]/rate. null clears the rate. */
export const setRateSchema = z.object({
  rateCents: z.number().int().nonnegative().nullable(),
});
