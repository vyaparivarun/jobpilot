import { clearSessionCookie, requireSession } from "@/lib/auth";
import { deleteAccount, filterStats, getProfile, getResumeMeta, listFilters, listSearches } from "@/lib/repo";
import { getLlm } from "@/lib/agents/llm";
import { assertSameOrigin, handler, json } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";

export const runtime = "nodejs";

export const GET = handler(async () => {
  const s = await requireSession();
  await rateLimit("api", s.userId);
  const [profile, resume, filters, searches, stats] = await Promise.all([
    getProfile(s.userId),
    getResumeMeta(s.userId),
    listFilters(s.userId),
    listSearches(s.userId, { limit: 40 }),
    filterStats(s.userId),
  ]);
  // "ai" only says whether an AI key is configured, so the dashboard can explain rule-based matching.
  return json({ profile, resume, filters, searches, stats, ai: getLlm() !== null });
});

/** Permanently deletes the account and every stored document (resume, jobs, audit). */
export const DELETE = handler(async (req: Request) => {
  assertSameOrigin(req);
  const s = await requireSession();
  await deleteAccount(s.userId);
  await clearSessionCookie();
  return json({ ok: true });
});
