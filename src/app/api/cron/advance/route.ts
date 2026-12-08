import { env } from "@/lib/env";
import { handler, HttpError, json } from "@/lib/http";
import { safeEqual } from "@/lib/crypto";
import { advanceDueSearches } from "@/lib/pipeline";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Daily Vercel cron backstop for searches whose browser tab was closed. */
export const GET = handler(async (req: Request) => {
  const secret = env().CRON_SECRET;
  if (!secret) throw new HttpError(503, "Cron is not configured");
  const auth = req.headers.get("authorization") ?? "";
  if (!safeEqual(auth, `Bearer ${secret}`)) throw new HttpError(401, "Unauthorized");
  return json(await advanceDueSearches(45_000));
});
