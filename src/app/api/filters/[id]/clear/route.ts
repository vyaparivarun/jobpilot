import { requireSession } from "@/lib/auth";
import { clearFilterMatches } from "@/lib/repo";
import { assertSameOrigin, handler, json } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";

export const runtime = "nodejs";

/** Removes a filter's untouched matches (new and dismissed). Shortlisted, approved and applied jobs stay. */
export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  assertSameOrigin(req);
  const s = await requireSession();
  await rateLimit("api", s.userId);
  return json({ cleared: await clearFilterMatches(s.userId, (await ctx.params).id) });
});
