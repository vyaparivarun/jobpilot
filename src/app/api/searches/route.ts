import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { createSearch, getResumeLines, listFilters, listSearches } from "@/lib/repo";
import { assertSameOrigin, handler, HttpError, json, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";

export const runtime = "nodejs";

const body = z.union([z.object({ filterId: z.string().regex(/^[a-f0-9]{24}$/) }), z.object({ all: z.literal(true) })]);

/**
 * Starts a search for one filter, or for every filter with { all: true }. Filters that are already
 * searching are skipped. The dashboard then drives each search with POST /api/searches/:id/step.
 */
export const POST = handler(async (req: Request) => {
  assertSameOrigin(req);
  const s = await requireSession();
  await rateLimit("search", s.userId);
  const input = body.parse(await readJson(req));
  const [filters, lines] = await Promise.all([listFilters(s.userId), getResumeLines(s.userId)]);
  if (!lines) throw new HttpError(400, "Upload your resume first");
  if (!filters.length) throw new HttpError(400, "Create a search filter first");
  if ("filterId" in input) {
    const searchId = await createSearch(s.userId, input.filterId);
    return json({ ok: true, searchIds: [searchId], searchId }, { status: 202 });
  }
  const searchIds: string[] = [];
  for (const f of filters) {
    try {
      searchIds.push(await createSearch(s.userId, f.id));
    } catch (e) {
      if (!(e instanceof HttpError) || e.status !== 409) throw e;
    }
  }
  if (!searchIds.length) throw new HttpError(409, "All your filters are already searching.");
  return json({ ok: true, searchIds }, { status: 202 });
});

const q = z.object({ filterId: z.string().regex(/^[a-f0-9]{24}$/).optional(), limit: z.coerce.number().int().min(1).max(100).optional() });

export const GET = handler(async (req: Request) => {
  const s = await requireSession();
  await rateLimit("api", s.userId);
  const params = q.parse(Object.fromEntries(new URL(req.url).searchParams));
  return json({ searches: await listSearches(s.userId, params) });
});
