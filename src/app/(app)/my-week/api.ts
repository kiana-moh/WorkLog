/*
 * Client-side helper for the finish-time mutation. Normalizes the API error
 * shape ({ error: { code, message } }) so the drag layer can surface the
 * server's literal message — including the new 409/422 cases.
 */

export interface ApiError {
  code: string;
  message: string;
}

export interface PatchResult {
  ok: boolean;
  status: number;
  error?: ApiError;
}

function extractError(body: unknown): ApiError {
  if (body && typeof body === "object" && "error" in body) {
    const err = (body as { error?: unknown }).error;
    if (err && typeof err === "object" && "code" in err && "message" in err) {
      const e = err as { code: unknown; message: unknown };
      return { code: String(e.code), message: String(e.message) };
    }
  }
  return { code: "UNKNOWN", message: "The change was rejected." };
}

async function patch(url: string, body: Record<string, string>): Promise<PatchResult> {
  const res = await fetch(url, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) {
    return { ok: true, status: res.status };
  }
  let errBody: unknown = null;
  try {
    errBody = await res.json();
  } catch {
    errBody = null;
  }
  return { ok: false, status: res.status, error: extractError(errBody) };
}

/** Edit a task interval's start AND finish (the click-to-edit task path). */
export function patchIntervalTimes(
  intervalId: string,
  newStartedAtIso: string,
  newEndedAtIso: string,
): Promise<PatchResult> {
  return patch(`/api/work/intervals/${intervalId}/times`, {
    newStartedAt: newStartedAtIso,
    newEndedAt: newEndedAtIso,
  });
}

/** Edit a work session's clock-in AND clock-out (the click-a-day path). */
export function patchSessionTimes(
  sessionId: string,
  newClockInIso: string,
  newClockOutIso: string,
): Promise<PatchResult> {
  return patch(`/api/work/sessions/${sessionId}/times`, {
    newClockIn: newClockInIso,
    newClockOut: newClockOutIso,
  });
}
