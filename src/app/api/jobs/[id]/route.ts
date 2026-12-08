import { requireSession } from "@/lib/auth";
import { getJobDetail, setJobStatus } from "@/lib/repo";
import { assertSameOrigin, handler, json, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { jobStatusSchema } from "@/lib/validation";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (_req: Request, ctx: Ctx) => {
  const s = await requireSession();
  await rateLimit("api", s.userId);
  const { id } = await ctx.params;
  return json({ job: await getJobDetail(s.userId, id) });
});

export const PATCH = handler(async (req: Request, ctx: Ctx) => {
  assertSameOrigin(req);
  const s = await requireSession();
  await rateLimit("api", s.userId);
  const { id } = await ctx.params;
  const { status } = jobStatusSchema.parse(await readJson(req));
  // "approved" must go through the batch approval endpoint (enforces the optional daily cap).
  if (status === "approved") return json({ error: "Use batch approval" }, { status: 400 });
  await setJobStatus(s.userId, id, status);
  return json({ ok: true });
});
