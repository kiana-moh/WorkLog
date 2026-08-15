"use client";
// Client: the shared mutation runner for the Today surface. Sets a busy flag to
// block double-submits, refreshes server state on success, and on failure
// surfaces the API's literal message in a toast. 409 conflicts
// (ALREADY_CLOCKED_IN / NOT_CLOCKED_IN / ALREADY_RUNNING_INTERVAL) mean another
// tab or device changed state, so it reconciles by refreshing rather than
// arguing with the server.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useToast } from "@/components/ui/Toast";
import type { PostResult } from "./api";

export function useSubmit() {
  const router = useRouter();
  const { show } = useToast();
  const [busy, setBusy] = useState(false);

  async function submit(
    fn: () => Promise<PostResult>,
    opts?: { onSuccess?: () => void },
  ): Promise<void> {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fn();
      if (res.ok) {
        opts?.onSuccess?.();
        router.refresh();
        return;
      }
      show(res.error?.message ?? "The request failed.", "critical");
      if (res.status === 409) {
        opts?.onSuccess?.();
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return { busy, submit };
}
