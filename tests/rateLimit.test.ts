import { describe, expect, it } from "vitest";
import { LIMITS, MemoryRateLimitStore, rateLimit, RateLimitError, setRateLimitStore } from "@/lib/rateLimit";

describe("rate limiting", () => {
  it("allows up to the limit then throws with Retry-After", async () => {
    setRateLimitStore(new MemoryRateLimitStore());
    for (let i = 0; i < LIMITS.login.limit; i++) await rateLimit("login", "1.2.3.4");
    const err = await rateLimit("login", "1.2.3.4").catch((e) => e);
    expect(err).toBeInstanceOf(RateLimitError);
    expect(err.retryAfterSec).toBeGreaterThan(0);
  });
  it("keys are isolated per identity and per limiter", async () => {
    setRateLimitStore(new MemoryRateLimitStore());
    for (let i = 0; i < LIMITS.login.limit; i++) await rateLimit("login", "a");
    await expect(rateLimit("login", "b")).resolves.toBeUndefined();
    await expect(rateLimit("api", "a")).resolves.toBeUndefined();
  });
});
