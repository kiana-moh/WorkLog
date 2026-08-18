import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: "must be YYYY-MM-DD" });

/** Query of GET /api/admin/pay/period — one user's period pay. */
export const payPeriodQuerySchema = z
  .object({
    start: isoDate,
    end: isoDate,
    userId: z.string().min(1),
  })
  .refine((q) => q.end >= q.start, {
    error: "end must be on or after start",
    path: ["end"],
  });

/** Query of GET /api/admin/pay/period/all — all users' period summaries. */
export const payPeriodAllQuerySchema = z
  .object({
    start: isoDate,
    end: isoDate,
  })
  .refine((q) => q.end >= q.start, {
    error: "end must be on or after start",
    path: ["end"],
  });
