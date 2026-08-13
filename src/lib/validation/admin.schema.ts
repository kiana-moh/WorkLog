import { z } from "zod";

/** Body of PATCH /api/admin/users/:id/active. */
export const setActiveSchema = z.object({
  active: z.boolean(),
});

/** Body of POST /api/admin/overtime/evaluate. Omit userId to evaluate everyone. */
export const evaluateOvertimeSchema = z.object({
  workDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: "must be YYYY-MM-DD" }),
  userId: z.string().min(1).optional(),
});

/** Body of POST /api/admin/overtime/:id/review. */
export const reviewOvertimeSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  note: z.string().trim().max(1000).optional(),
});
