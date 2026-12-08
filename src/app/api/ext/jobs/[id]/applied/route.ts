import { handler, json } from "@/lib/http";
import { rateLimit } from "@/lib/rateLimit";
import { requireExtensionUser } from "@/lib/extension";
import { setJobStatus } from "@/lib/repo";

export const runtime = "nodejs";

/** Extension: the user says they submitted this application. */
export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const userId = await requireExtensionUser(req);
  await rateLimit("api", userId);
  const { id } = await ctx.params;
  await setJobStatus(userId, id, "applied");
  return json({ ok: true });
});
