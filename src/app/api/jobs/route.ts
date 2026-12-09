import { requireSession } from "@/lib/auth";
import { countJobs, pageJobs, setJobsStatus } from "@/lib/repo";
import { assertSameOrigin, handler, json, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { bulkStatusSchema, jobQuerySchema } from "@/lib/validation";

export const runtime = "nodejs";

/** Jobs in a scope (filter, search run, text, min score), plus counts per status for the same scope. */
export const GET = handler(async (req: Request) => {
  const s = await requireSession();
  await rateLimit("api", s.userId);
  const params = jobQuerySchema.parse(Object.fromEntries(new URL(req.url).searchParams));
  const { run: _run, page: _page, pageSize: _size, ...scope } = params;
  const [{ jobs, total }, counts] = await Promise.all([pageJobs(s.userId, params), countJobs(s.userId, scope)]);
  return json({ jobs, total, counts });
});

/** Bulk shortlist, dismiss or restore. Approval goes through /api/applications/approve. */
export const PATCH = handler(async (req: Request) => {
  assertSameOrigin(req);
  const s = await requireSession();
  await rateLimit("api", s.userId);
  const { jobIds, status } = bulkStatusSchema.parse(await readJson(req));
  return json({ updated: await setJobsStatus(s.userId, jobIds, status) });
});
