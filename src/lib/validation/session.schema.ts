import { z } from "zod";

/** Body of POST /api/sessions/clock-in. Clock-out takes no body. */
export const clockInSchema = z.object({
  location: z.enum(["HOME", "OFFICE"]),
});

export type ClockInInput = z.infer<typeof clockInSchema>;
