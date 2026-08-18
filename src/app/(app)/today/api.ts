/*
 * Client-side fetch helpers for the Today surface. Used only by client
 * components; they call the existing API routes and normalize the error shape
 * ({ error: { code, message } }) so callers can surface literal copy.
 */

export interface ApiError {
  code: string;
  message: string;
}

export interface PostResult {
  ok: boolean;
  status: number;
  error?: ApiError;
}

export interface GetResult<T> {
  ok: boolean;
  status: number;
  data?: T;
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
  return { code: "UNKNOWN", message: "The request failed." };
}

async function readBody(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

export async function postJson(path: string, body?: unknown): Promise<PostResult> {
  const res = await fetch(path, {
    method: "POST",
    headers: body !== undefined ? { "content-type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.ok) {
    return { ok: true, status: res.status };
  }
  return { ok: false, status: res.status, error: extractError(await readBody(res)) };
}

export async function getJson<T>(path: string): Promise<GetResult<T>> {
  const res = await fetch(path);
  const body = await readBody(res);
  if (res.ok) {
    return { ok: true, status: res.status, data: body as T };
  }
  return { ok: false, status: res.status, error: extractError(body) };
}
