import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { env } from "./env";
import { RateLimitError } from "./rateLimit";

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

export function json<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, { ...init, headers: { "Cache-Control": "no-store", ...(init?.headers ?? {}) } });
}

/** Wraps a route handler with uniform error handling. Never leaks stack traces or internal messages. */
export function handler<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message, details: err.details }, { status: err.status });
      if (err instanceof RateLimitError)
        return json({ error: "Too many requests. Please slow down." }, { status: 429, headers: { "Retry-After": String(err.retryAfterSec) } });
      if (err instanceof ZodError)
        return json(
          { error: "Invalid input", details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
          { status: 400 },
        );
      console.error("[api] unhandled", err instanceof Error ? err.message : err);
      return json({ error: "Something went wrong" }, { status: 500 });
    }
  };
}

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}

/**
 * CSRF defence for cookie-authenticated, state-changing requests:
 * SameSite=Lax cookie + strict Origin check against APP_URL.
 */
export function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  const expected = new URL(env().APP_URL).origin;
  if (!origin || origin !== expected) throw new HttpError(403, "Cross-site request blocked");
}

export async function readJson(req: Request, maxBytes = 64 * 1024): Promise<unknown> {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > maxBytes) throw new HttpError(413, "Payload too large");
  const raw = await req.text();
  if (Buffer.byteLength(raw) > maxBytes) throw new HttpError(413, "Payload too large");
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, "Malformed JSON");
  }
}
