import { NextResponse } from "next/server";

/**
 * Liveness probe. Deliberately unauthenticated and dependency-free: it reports
 * only that the Node server is up and serving, which is exactly what the Docker
 * healthcheck and the Nginx upstream need to know. It touches no database and
 * returns no data, so exposing it on the LAN leaks nothing.
 */
export const dynamic = "force-dynamic";

export function GET(): NextResponse {
  return NextResponse.json({ status: "ok" }, { status: 200 });
}
