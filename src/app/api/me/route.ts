import { clearSessionCookie, requireSession } from "@/lib/auth";
import { deleteAccount, getPreferences, getProfile, getResumeMeta, listSearches } from "@/lib/repo";
import { assertSameOrigin, handler, json } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";

export const runtime = "nodejs";

export const GET = handler(async () => {
  const s = await requireSession();
  await rateLimit("api", s.userId);
  const [profile, resume, preferences, searches] = await Promise.all([
    getProfile(s.userId),
    getResumeMeta(s.userId),
    getPreferences(s.userId),
    listSearches(s.userId),
  ]);
  return json({ profile, resume, preferences, searches });
});

/** Permanently deletes the account and every stored document (resume, jobs, audit). */
export const DELETE = handler(async (req: Request) => {
  assertSameOrigin(req);
  const s = await requireSession();
  await deleteAccount(s.userId);
  await clearSessionCookie();
  return json({ ok: true });
});
