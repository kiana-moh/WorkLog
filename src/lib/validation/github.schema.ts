import { z } from "zod";

/** Query of GET /api/github/issues (all fields optional). */
export const listIssuesQuerySchema = z.object({
  query: z.string().trim().min(1).max(100).optional(),
  repo: z.string().trim().min(1).max(200).optional(),
});

export type ListIssuesQuery = z.infer<typeof listIssuesQuerySchema>;
