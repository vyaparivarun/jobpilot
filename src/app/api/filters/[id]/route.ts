import { requireSession } from "@/lib/auth";
import { deleteFilter, getFilter, updateFilter } from "@/lib/repo";
import { assertSameOrigin, handler, json, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { filterSchema } from "@/lib/validation";

export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (_req: Request, ctx: Ctx) => {
  const s = await requireSession();
  await rateLimit("api", s.userId);
  return json({ filter: await getFilter(s.userId, (await ctx.params).id) });
});

export const PUT = handler(async (req: Request, ctx: Ctx) => {
  assertSameOrigin(req);
  const s = await requireSession();
  await rateLimit("api", s.userId);
  const { name, ...prefs } = filterSchema.parse(await readJson(req));
  return json(await updateFilter(s.userId, (await ctx.params).id, name, prefs));
});

export const DELETE = handler(async (req: Request, ctx: Ctx) => {
  assertSameOrigin(req);
  const s = await requireSession();
  await rateLimit("api", s.userId);
  await deleteFilter(s.userId, (await ctx.params).id);
  return json({ ok: true });
});
