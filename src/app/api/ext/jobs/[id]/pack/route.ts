import { handler, json } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { requireExtensionUser } from "@/lib/extension";
import { applyPack } from "@/lib/applyPack";

export const runtime = "nodejs";

/** Extension: profile, cover note and tailored resume PDF for one of the user's jobs. */
export const GET = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const userId = await requireExtensionUser(req);
  await rateLimit("api", userId);
  const { id } = await ctx.params;
  return json(await applyPack(userId, id), { headers: { "Cache-Control": "no-store" } });
});
