import { requireSession } from "@/lib/auth";
import { createFilter, listFilters } from "@/lib/repo";
import { assertSameOrigin, handler, json, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { filterSchema } from "@/lib/validation";

export const runtime = "nodejs";

export const GET = handler(async () => {
  const s = await requireSession();
  await rateLimit("api", s.userId);
  return json({ filters: await listFilters(s.userId) });
});

/** Saves a new named filter. */
export const POST = handler(async (req: Request) => {
  assertSameOrigin(req);
  const s = await requireSession();
  await rateLimit("api", s.userId);
  const { name, ...prefs } = filterSchema.parse(await readJson(req));
  return json({ filter: await createFilter(s.userId, name, prefs) }, { status: 201 });
});
