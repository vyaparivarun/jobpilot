import { getDb } from "./db";

export interface RateLimitStore {
  /** Atomically increments the counter for key in the current window, returns new count. */
  hit(key: string, windowMs: number): Promise<{ count: number; resetAt: Date }>;
}

export class MongoRateLimitStore implements RateLimitStore {
  async hit(key: string, windowMs: number) {
    const db = await getDb();
    const windowStart = Math.floor(Date.now() / windowMs) * windowMs;
    const resetAt = new Date(windowStart + windowMs);
    const doc = await db.collection<{ _id: string; count: number; expiresAt: Date }>("rate_limits").findOneAndUpdate(
      { _id: `${key}:${windowStart}` },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: resetAt } },
      { upsert: true, returnDocument: "after" },
    );
    return { count: doc?.count ?? 1, resetAt };
  }
}

export class MemoryRateLimitStore implements RateLimitStore {
  private map = new Map<string, number>();
  async hit(key: string, windowMs: number) {
    const windowStart = Math.floor(Date.now() / windowMs) * windowMs;
    const k = `${key}:${windowStart}`;
    const count = (this.map.get(k) ?? 0) + 1;
    this.map.set(k, count);
    return { count, resetAt: new Date(windowStart + windowMs) };
  }
}

export const LIMITS = {
  login: { limit: 8, windowMs: 15 * 60_000 },
  upload: { limit: 10, windowMs: 60 * 60_000 },
  // No daily cap on searches; this only stops a runaway loop from hammering job boards.
  search: { limit: 60, windowMs: 60 * 60_000 },
  api: { limit: 120, windowMs: 60_000 },
  webhook: { limit: 60, windowMs: 60_000 },
} as const;
export type LimitName = keyof typeof LIMITS;

let store: RateLimitStore = new MongoRateLimitStore();
export function setRateLimitStore(s: RateLimitStore) {
  store = s;
}

export class RateLimitError extends Error {
  constructor(public retryAfterSec: number) {
    super("Too many requests");
  }
}

export async function rateLimit(name: LimitName, identity: string): Promise<void> {
  const { limit, windowMs } = LIMITS[name];
  const { count, resetAt } = await store.hit(`${name}:${identity}`, windowMs);
  if (count > limit) {
    throw new RateLimitError(Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000)));
  }
}
