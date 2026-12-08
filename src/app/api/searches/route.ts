import { requireSession } from "@/lib/auth";
import { createSearch, getPreferences, getResumeLines, listSearches } from "@/lib/repo";
import { assertSameOrigin, handler, HttpError, json } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";

export const runtime = "nodejs";

/** Creates a search. The dashboard then drives it with POST /api/searches/:id/step. */
export const POST = handler(async (req: Request) => {
  assertSameOrigin(req);
  const s = await requireSession();
  await rateLimit("search", s.userId);
  const [prefs, lines] = await Promise.all([getPreferences(s.userId), getResumeLines(s.userId)]);
  if (!lines) throw new HttpError(400, "Upload your resume first");
  if (!prefs) throw new HttpError(400, "Save your job preferences first");
  const searchId = await createSearch(s.userId);
  return json({ ok: true, searchId }, { status: 202 });
});

export const GET = handler(async () => {
  const s = await requireSession();
  await rateLimit("api", s.userId);
  return json({ searches: await listSearches(s.userId) });
});
