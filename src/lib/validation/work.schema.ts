import { z } from "zod";

/**
 * Body of POST /api/work/start: resume an existing task by id, or describe a
 * new one (discriminated on `kind`).
 */
export const startWorkSchema = z.union([
  z.object({ existingTaskId: z.string().min(1) }),
  z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("FREE_TEXT"),
      description: z.string().trim().min(1).max(500),
    }),
    z.object({
      kind: z.literal("GITHUB_ISSUE"),
      githubRepo: z.string().min(1),
      githubIssueNumber: z.number().int().positive(),
      githubIssueTitle: z.string().min(1),
      githubIssueUrl: z.url(),
    }),
  ]),
]);

export type StartWorkBody = z.infer<typeof startWorkSchema>;

/** Body of PATCH /api/work/intervals/:id/finish-time. */
export const editFinishTimeSchema = z.object({
  newEndedAt: z.iso
    .datetime({ offset: true, error: "must be an ISO 8601 datetime" })
    .transform((value) => new Date(value)),
});

export type EditFinishTimeBody = z.infer<typeof editFinishTimeSchema>;

const isoDateTime = z.iso
  .datetime({ offset: true, error: "must be an ISO 8601 datetime" })
  .transform((value) => new Date(value));

/** Body of PATCH /api/work/intervals/:id/times — edit a task's start & end. */
export const editIntervalTimesSchema = z
  .object({ newStartedAt: isoDateTime, newEndedAt: isoDateTime })
  .refine((b) => b.newEndedAt.getTime() > b.newStartedAt.getTime(), {
    error: "finish must be after start",
    path: ["newEndedAt"],
  });

export type EditIntervalTimesBody = z.infer<typeof editIntervalTimesSchema>;

/** Body of PATCH /api/work/sessions/:id/times — edit a session's clock in/out. */
export const editSessionTimesSchema = z
  .object({ newClockIn: isoDateTime, newClockOut: isoDateTime })
  .refine((b) => b.newClockOut.getTime() > b.newClockIn.getTime(), {
    error: "clock-out must be after clock-in",
    path: ["newClockOut"],
  });

export type EditSessionTimesBody = z.infer<typeof editSessionTimesSchema>;

/** Query of GET /api/work/tasks. */
export const listTasksQuerySchema = z.object({
  status: z.enum(["ACTIVE", "COMPLETED", "ARCHIVED"]).optional(),
});
