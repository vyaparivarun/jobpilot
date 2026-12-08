import { env } from "@/lib/env";
import { handler, HttpError, json } from "@/lib/http";
import { safeEqual } from "@/lib/crypto";
import { advanceDueSearches, startDailySearches } from "@/lib/pipeline";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Advances background searches. `?start=1` first starts the daily search for opted-in users.
 * Called by the daily Vercel cron and repeatedly by the free GitHub Actions "Daily job search" workflow.
 */
export const GET = handler(async (req: Request) => {
  const secret = env().CRON_SECRET;
  if (!secret) throw new HttpError(503, "Cron is not configured");
  const auth = req.headers.get("authorization") ?? "";
  if (!safeEqual(auth, `Bearer ${secret}`)) throw new HttpError(401, "Unauthorized");
  const start = new URL(req.url).searchParams.get("start") === "1";
  const started = start ? await startDailySearches() : 0;
  return json({ started, ...(await advanceDueSearches(start ? 35_000 : 45_000)) });
});
