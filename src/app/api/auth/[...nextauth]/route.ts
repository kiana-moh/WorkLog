import { handlers } from "@/lib/auth/config";

// force-dynamic so `next build` never executes these handlers (which would
// touch env in the secret-less builder); auth is inherently per-request anyway.
export const dynamic = "force-dynamic";

export const { GET, POST } = handlers;
