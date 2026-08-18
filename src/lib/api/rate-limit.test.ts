import { describe, expect, it } from "vitest";
import { createRateLimiter } from "./rate-limit";

describe("createRateLimiter (sliding window)", () => {
  it("allows up to `max` hits per key within the window, then blocks", () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 1 });
    const t0 = 1_000_000;

    const first = limiter.check("user-1", t0);
    expect(first.allowed).toBe(true);

    const second = limiter.check("user-1", t0 + 5_000);
    expect(second.allowed).toBe(false);
    // Oldest hit was at t0; it ages out 60s later, i.e. 55s from t0+5s.
    expect(second.retryAfterSeconds).toBe(55);
  });

  it("allows again once the window has fully elapsed", () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 1 });
    const t0 = 2_000_000;

    expect(limiter.check("user-1", t0).allowed).toBe(true);
    expect(limiter.check("user-1", t0 + 59_999).allowed).toBe(false);
    // At exactly +60s the first hit is no longer strictly inside the window.
    expect(limiter.check("user-1", t0 + 60_001).allowed).toBe(true);
  });

  it("tracks keys independently", () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 1 });
    const t0 = 3_000_000;

    expect(limiter.check("user-a", t0).allowed).toBe(true);
    // A different user is unaffected by user-a's hit.
    expect(limiter.check("user-b", t0).allowed).toBe(true);
    expect(limiter.check("user-a", t0 + 1).allowed).toBe(false);
  });

  it("honours a higher max before blocking", () => {
    const limiter = createRateLimiter({ windowMs: 1_000, max: 3 });
    const t0 = 4_000_000;
    expect(limiter.check("k", t0).allowed).toBe(true);
    expect(limiter.check("k", t0).allowed).toBe(true);
    expect(limiter.check("k", t0).allowed).toBe(true);
    expect(limiter.check("k", t0).allowed).toBe(false);
  });

  it("clear() drops all state", () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 1 });
    const t0 = 5_000_000;
    expect(limiter.check("k", t0).allowed).toBe(true);
    expect(limiter.check("k", t0).allowed).toBe(false);
    limiter.clear();
    expect(limiter.check("k", t0).allowed).toBe(true);
  });
});
