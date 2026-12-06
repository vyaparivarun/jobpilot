import { requireSession } from "@/lib/auth";
import { createSearch, getPreferences, getResumeLines, listSearches, markSearch } from "@/lib/repo";
import { assertSameOrigin, handler, HttpError, json } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { triggerN8nSearch } from "@/lib/n8n";
import { hmacSha256Hex } from "@/lib/crypto";
import { env } from "@/lib/env";

export const runtime = "nodejs";

export const POST = handler(async (req: Request) => {
  assertSameOrigin(req);
  const s = await requireSession();
  await rateLimit("search", s.userId);
  const [prefs, lines] = await Promise.all([getPreferences(s.userId), getResumeLines(s.userId)]);
  if (!lines) throw new HttpError(400, "Upload your resume first");
  if (!prefs) throw new HttpError(400, "Save your job preferences first");
  const searchId = await createSearch(s.userId);
  try {
    await triggerN8nSearch({
      searchId,
      userRef: hmacSha256Hex(env().N8N_CALLBACK_SECRET, s.userId).slice(0, 16),
      preferences: prefs,
      resume: { lines },
      callbackUrl: new URL("/api/webhooks/n8n", env().APP_URL).toString(),
      limits: { maxJobs: 60, maxTailored: 6 }, // small enough for free-tier LLM rate limits
    });
    await markSearch(searchId, "running");
  } catch (e) {
    await markSearch(searchId, "failed", { error: e instanceof HttpError ? e.message : "Could not start the search" });
    throw e;
  }
  return json({ ok: true, searchId }, { status: 202 });
});

export const GET = handler(async () => {
  const s = await requireSession();
  await rateLimit("api", s.userId);
  return json({ searches: await listSearches(s.userId) });
});
