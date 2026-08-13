import { z } from "zod";

/** Body of PUT /api/admin/users/[id]/rate. null clears the rate. */
export const setRateSchema = z.object({
  rateCents: z.number().int().nonnegative().nullable(),
});
