import { requireSession } from "@/lib/auth";
import { assertSameOrigin, handler, json } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { advanceSearch } from "@/lib/pipeline";

export const runtime = "nodejs";
// Vercel Hobby allows up to 60 s; each step does ~12 s of work plus at most one LLM call (40 s timeout).
export const maxDuration = 60;

/** Runs the next slice of the user's own search. Idempotent and lock-protected, so retries are safe. */
export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  assertSameOrigin(req);
  const s = await requireSession();
  await rateLimit("api", s.userId);
  const { id } = await ctx.params;
  return json({ search: await advanceSearch(id, { userId: s.userId }) });
});
