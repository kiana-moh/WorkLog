"use client";
// Client: a cosmetic elapsed-time display that ticks once per second from a
// server-provided start timestamp. The server stays authoritative on write —
// this display is never used as a persisted value.
import { useEffect, useState } from "react";
import { formatClock } from "./format";

export function LiveDuration({
  startIso,
  serverNowIso,
}: {
  startIso: string;
  serverNowIso: string;
}) {
  const startMs = Date.parse(startIso);
  const serverNowMs = Date.parse(serverNowIso);

  // Initialise from the server clock so SSR and the first client render agree
  // (no hydration mismatch). After mount we tick from the *absolute* start
  // timestamp against the client clock — never from serverNowIso. That matters
  // because Next's client Router Cache can replay a stale /today payload on
  // navigation (serverNowIso frozen near the moment the timer started), which
  // would otherwise make the display restart from 0 each time you return. The
  // start timestamp is absolute and immutable, so elapsed is always correct.
  const [elapsedMs, setElapsedMs] = useState(() => Math.max(0, serverNowMs - startMs));

  useEffect(() => {
    const tick = () => setElapsedMs(Math.max(0, Date.now() - startMs));
    tick(); // correct immediately on mount, before the first interval fires
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [startMs]);

  return (
    <span aria-live="off" className="tabular-nums">
      {formatClock(elapsedMs)}
    </span>
  );
}
